import { getSupabase } from './supabaseClient';
import { getAuthHeaders } from '../services/AccessService';

export type DbArchitectureMode = 'single' | 'dual';

const MODE_CACHE_KEY = 'xeenaps_db_architecture_mode';
let cachedMode: DbArchitectureMode = (() => {
  try {
    const saved = localStorage.getItem(MODE_CACHE_KEY);
    return saved === 'dual' ? 'dual' : 'single';
  } catch {
    return 'single';
  }
})();

export const getCachedResearchDbMode = (): DbArchitectureMode => cachedMode;

export const setCachedResearchDbMode = (mode: DbArchitectureMode): void => {
  cachedMode = mode === 'dual' ? 'dual' : 'single';
  try {
    localStorage.setItem(MODE_CACHE_KEY, cachedMode);
  } catch {
    // Ignore storage issues
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-db-mode-updated', { detail: cachedMode }));
  }
};

export const hydrateResearchDbMode = async (): Promise<DbArchitectureMode> => {
  try {
    const res = await fetch('/api/db-config', {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) return cachedMode;
    const data = await res.json();
    const resolved: DbArchitectureMode = data?.dbMode === 'dual' ? 'dual' : 'single';
    setCachedResearchDbMode(resolved);
    return resolved;
  } catch {
    return cachedMode;
  }
};

type NeonFilter =
  | { type: 'eq'; column: string; value: any }
  | { type: 'in'; column: string; values: any[] }
  | { type: 'gte'; column: string; value: any }
  | { type: 'lte'; column: string; value: any }
  | { type: 'ilike'; column: string; pattern: string }
  | { type: 'or'; expression: string };

interface QueryResponse {
  data: any;
  count?: number | null;
  error: any;
}

class NeonTableQueryBuilder implements PromiseLike<QueryResponse> {
  private table: string;
  private operation: 'select' | 'upsert' | 'update' | 'delete' = 'select';
  private selectCols = '*';
  private countExact = false;
  private payload: any = null;
  private onConflict = 'id';
  private filters: NeonFilter[] = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeFrom: number | undefined;
  private rangeTo: number | undefined;
  private maybeSingleFlag = false;
  private signal?: AbortSignal;

  constructor(table: string) {
    this.table = table;
  }

  select(columns: string = '*', options?: { count?: 'exact' | 'planned' | 'estimated' }) {
    this.operation = 'select';
    this.selectCols = columns || '*';
    if (options?.count === 'exact') {
      this.countExact = true;
    }
    return this;
  }

  upsert(payload: Record<string, any> | Record<string, any>[], options?: { onConflict?: string }) {
    this.operation = 'upsert';
    this.payload = payload;
    this.onConflict = options?.onConflict || 'id';
    return this;
  }

  insert(payload: Record<string, any> | Record<string, any>[]) {
    return this.upsert(payload, { onConflict: 'id' });
  }

  update(patch: Record<string, any>) {
    this.operation = 'update';
    this.payload = patch;
    return this;
  }

  delete() {
    this.operation = 'delete';
    return this;
  }

  eq(column: string, value: any) {
    this.filters.push({ type: 'eq', column, value });
    return this;
  }

  in(column: string, values: any[]) {
    this.filters.push({ type: 'in', column, values });
    return this;
  }

  gte(column: string, value: any) {
    this.filters.push({ type: 'gte', column, value });
    return this;
  }

  lte(column: string, value: any) {
    this.filters.push({ type: 'lte', column, value });
    return this;
  }

  ilike(column: string, pattern: string) {
    this.filters.push({ type: 'ilike', column, pattern });
    return this;
  }

  or(expression: string) {
    this.filters.push({ type: 'or', expression });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }

  maybeSingle() {
    this.maybeSingleFlag = true;
    return this;
  }

  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }

  private async execute(): Promise<QueryResponse> {
    try {
      const res = await fetch('/api/neon/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        credentials: 'include',
        signal: this.signal,
        body: JSON.stringify({
          table: this.table,
          operation: this.operation,
          select: this.selectCols,
          countExact: this.countExact,
          payload: this.payload,
          onConflict: this.onConflict,
          filters: this.filters,
          orders: this.orders,
          rangeFrom: this.rangeFrom,
          rangeTo: this.rangeTo,
          maybeSingle: this.maybeSingleFlag,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          data: null,
          count: null,
          error: json?.error || { message: `HTTP ${res.status}` },
        };
      }
      return {
        data: json?.data ?? null,
        count: json?.count ?? null,
        error: json?.error ?? null,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw err;
      }
      return {
        data: null,
        count: null,
        error: { message: err?.message || 'Network failure querying Neon DB.' },
      };
    }
  }

  then<TResult1 = QueryResponse, TResult2 = never>(
    onfulfilled?: ((value: QueryResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

const neonProxyClient = {
  from: (table: string) => new NeonTableQueryBuilder(table),
};

/**
 * Resolves active Research Workbench database client:
 * - `'single'`: Supabase DB #1 (default)
 * - `'dual'`: Authenticated Neon PostgreSQL Proxy DB #2 (`/api/neon/query`)
 */
export const getResearchDbClient = (): any => {
  if (cachedMode === 'dual') {
    return neonProxyClient;
  }
  return getSupabase();
};
