import {
  applyAuthenticatedCors,
  isRequestAuthenticated,
  resolveNeonDatabaseUrl,
} from '../_utils/serverSecurity';
import {
  coerceParamValue,
  getNeonPool,
  quoteIdent,
  RESEARCH_TABLE_SCHEMAS,
  ResearchTableSchema,
  resolveAllowedColumn,
} from '../_utils/neonSchema';

type FilterOp =
  | { type: 'eq'; column: string; value: any }
  | { type: 'in'; column: string; values: any[] }
  | { type: 'gte'; column: string; value: any }
  | { type: 'lte'; column: string; value: any }
  | { type: 'ilike'; column: string; pattern: string }
  | { type: 'or'; expression: string };

interface OrderSpec {
  column: string;
  ascending: boolean;
}

function splitPostgrestOrClauses(
  schema: ResearchTableSchema,
  expression: string
): string[] {
  const expr = String(expression || '').trim();
  if (!expr) return [];

  const boundaryRegex = /(?:^|,)\s*([a-zA-Z0-9_]+)\.(ilike|eq)\./g;
  const starts: Array<{ commaIdx: number; clauseStart: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = boundaryRegex.exec(expr)) !== null) {
    const candidateCol = match[1];
    if (!resolveAllowedColumn(schema, candidateCol)) continue;
    const rawMatch = match[0];
    const hasLeadingComma = rawMatch.startsWith(',');
    const offsetAfterComma = hasLeadingComma ? rawMatch.slice(1).search(/\S/) : rawMatch.search(/\S/);
    const commaIdx = match.index;
    const clauseStart = hasLeadingComma
      ? match.index + 1 + Math.max(0, offsetAfterComma)
      : match.index + Math.max(0, offsetAfterComma);
    starts.push({ commaIdx, clauseStart });
  }

  if (starts.length === 0 || starts[0].clauseStart > 0) {
    return [expr];
  }

  const clauses: string[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i].clauseStart;
    const end = i + 1 < starts.length ? starts[i + 1].commaIdx : expr.length;
    const slice = expr.slice(start, end).trim();
    if (slice) clauses.push(slice);
  }
  return clauses;
}

function buildWhereClause(
  schema: ResearchTableSchema,
  filters: FilterOp[],
  params: any[]
): { sql: string; error?: string } {
  if (!Array.isArray(filters) || filters.length === 0) {
    return { sql: '' };
  }

  const parts: string[] = [];

  for (const f of filters) {
    if (!f || typeof f !== 'object') continue;

    if (f.type === 'or') {
      // Parse PostgREST .or() clauses cleanly without breaking on commas inside values
      const subClauses = splitPostgrestOrClauses(schema, String(f.expression || ''));

      const orParts: string[] = [];
      for (const clause of subClauses) {
        const match = clause.match(/^([a-zA-Z0-9_]+)\.(ilike|eq)\.(.*)$/);
        if (!match) {
          return { sql: '', error: `Unsupported OR expression clause: ${clause}` };
        }
        const [, rawCol, op, rawVal] = match;
        const col = resolveAllowedColumn(schema, rawCol);
        if (!col) {
          return { sql: '', error: `Disallowed column in filter: ${rawCol}` };
        }
        params.push(rawVal);
        const paramIdx = params.length;
        if (op === 'ilike') {
          orParts.push(`${quoteIdent(col)} ILIKE $${paramIdx}`);
        } else {
          orParts.push(`${quoteIdent(col)} = $${paramIdx}`);
        }
      }
      if (orParts.length > 0) {
        parts.push(`(${orParts.join(' OR ')})`);
      }
      continue;
    }

    const col = resolveAllowedColumn(schema, f.column);
    if (!col) {
      return { sql: '', error: `Disallowed filter column: ${f.column}` };
    }
    const ident = quoteIdent(col);

    if (f.type === 'eq') {
      params.push(f.value);
      parts.push(`${ident} = $${params.length}`);
    } else if (f.type === 'gte') {
      params.push(f.value);
      parts.push(`${ident} >= $${params.length}`);
    } else if (f.type === 'lte') {
      params.push(f.value);
      parts.push(`${ident} <= $${params.length}`);
    } else if (f.type === 'ilike') {
      params.push(String(f.pattern || ''));
      parts.push(`${ident} ILIKE $${params.length}`);
    } else if (f.type === 'in') {
      const vals = Array.isArray(f.values) ? f.values : [];
      if (vals.length === 0) {
        parts.push('FALSE');
      } else {
        const placeholders: string[] = [];
        for (const v of vals) {
          params.push(v);
          placeholders.push(`$${params.length}`);
        }
        parts.push(`${ident} IN (${placeholders.join(', ')})`);
      }
    }
  }

  return {
    sql: parts.length > 0 ? `WHERE ${parts.join(' AND ')}` : '',
  };
}

export default async function handler(req: any, res: any) {
  if (!applyAuthenticatedCors(req, res, 'POST, OPTIONS')) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method Not Allowed' } });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({
      error: { message: 'Authentication required to query secondary database.' },
    });
  }

  const body = req.body || {};
  const tableName = String(body.table || '').trim();
  const schema = RESEARCH_TABLE_SCHEMAS[tableName];
  if (!schema) {
    return res.status(403).json({
      error: { message: `Table "${tableName}" is not permitted on Secondary Neon DB.` },
    });
  }

  const neonUri = await resolveNeonDatabaseUrl();
  if (!neonUri) {
    return res.status(503).json({
      error: { message: 'Secondary Neon database URI is not configured.' },
    });
  }

  const operation = String(body.operation || 'select').toLowerCase();
  const filters: FilterOp[] = Array.isArray(body.filters) ? body.filters : [];
  const orders: OrderSpec[] = Array.isArray(body.orders) ? body.orders : [];
  const pool = getNeonPool(neonUri);

  try {
    if (operation === 'select') {
      const rawSelect = String(body.select || '*').trim();
      let selectSql = '*';
      if (rawSelect !== '*') {
        const requestedCols = rawSelect
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        const safeCols: string[] = [];
        for (const rc of requestedCols) {
          const resolved = resolveAllowedColumn(schema, rc);
          if (resolved) {
            safeCols.push(quoteIdent(resolved));
          }
        }
        if (safeCols.length > 0) {
          selectSql = safeCols.join(', ');
        }
      }

      const params: any[] = [];
      const where = buildWhereClause(schema, filters, params);
      if (where.error) {
        return res.status(400).json({ data: null, error: { message: where.error } });
      }

      const orderClauses: string[] = [];
      for (const ord of orders) {
        const resolved = resolveAllowedColumn(schema, ord.column);
        if (resolved) {
          orderClauses.push(`${quoteIdent(resolved)} ${ord.ascending ? 'ASC' : 'DESC'}`);
        }
      }
      const orderSql = orderClauses.length > 0 ? `ORDER BY ${orderClauses.join(', ')}` : '';

      let limitSql = 'LIMIT 1000';
      if (body.maybeSingle) {
        limitSql = 'LIMIT 1';
      } else if (
        typeof body.rangeFrom === 'number' &&
        typeof body.rangeTo === 'number' &&
        body.rangeTo >= body.rangeFrom
      ) {
        const offset = Math.max(0, Math.floor(body.rangeFrom));
        const limit = Math.min(1000, Math.max(1, Math.floor(body.rangeTo - body.rangeFrom + 1)));
        limitSql = `LIMIT ${limit} OFFSET ${offset}`;
      }

      let count: number | null = null;
      if (body.countExact) {
        const countRes = await pool.query(
          `SELECT COUNT(*)::int AS total FROM public.${tableName} ${where.sql}`,
          params
        );
        count = Number(countRes.rows[0]?.total || 0);
      }

      const dataRes = await pool.query(
        `SELECT ${selectSql} FROM public.${tableName} ${where.sql} ${orderSql} ${limitSql}`,
        params
      );

      if (body.maybeSingle) {
        return res.status(200).json({
          data: dataRes.rows[0] || null,
          count,
          error: null,
        });
      }

      return res.status(200).json({
        data: dataRes.rows,
        count,
        error: null,
      });
    }

    if (operation === 'upsert') {
      const rowsInput: Record<string, any>[] = Array.isArray(body.payload)
        ? body.payload
        : body.payload && typeof body.payload === 'object'
        ? [body.payload]
        : [];

      if (rowsInput.length === 0) {
        return res.status(200).json({ data: [], error: null });
      }
      if (rowsInput.length > 500) {
        return res.status(400).json({
          error: { message: 'Upsert batch size cannot exceed 500 rows per request.' },
        });
      }

      const requestedConflict = String(body.onConflict || 'id').trim();
      const conflictCol =
        (schema.conflictKeys.includes(requestedConflict) &&
          resolveAllowedColumn(schema, requestedConflict)) ||
        'id';

      // Collect safe union of columns present in first row (all rows share shape in batch calls)
      const safeCols: string[] = [];
      for (const rawKey of Object.keys(rowsInput[0])) {
        const resolved = resolveAllowedColumn(schema, rawKey);
        if (resolved && !safeCols.includes(resolved)) {
          safeCols.push(resolved);
        }
      }
      if (!safeCols.includes('id')) {
        return res.status(400).json({
          error: { message: 'Primary key "id" is required for upsert.' },
        });
      }

      const quotedCols = safeCols.map(quoteIdent).join(', ');
      const updateCols = safeCols
        .filter((c) => c !== conflictCol)
        .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
        .join(', ');

      const params: any[] = [];
      const rowPlaceholders: string[] = [];
      for (const row of rowsInput) {
        const placeholders: string[] = [];
        for (const col of safeCols) {
          params.push(coerceParamValue(schema, col, row[col]));
          const castSuffix = schema.jsonbColumns.has(col)
            ? '::jsonb'
            : schema.arrayColumns.has(col)
            ? '::text[]'
            : '';
          placeholders.push(`$${params.length}${castSuffix}`);
        }
        rowPlaceholders.push(`(${placeholders.join(', ')})`);
      }

      const onConflictSql = updateCols
        ? `ON CONFLICT (${quoteIdent(conflictCol)}) DO UPDATE SET ${updateCols}`
        : `ON CONFLICT (${quoteIdent(conflictCol)}) DO NOTHING`;

      await pool.query(
        `INSERT INTO public.${tableName} (${quotedCols}) VALUES ${rowPlaceholders.join(', ')} ${onConflictSql}`,
        params
      );

      return res.status(200).json({ data: null, error: null });
    }

    if (operation === 'update') {
      const patch = body.payload && typeof body.payload === 'object' ? body.payload : {};
      const params: any[] = [];
      const setParts: string[] = [];

      for (const [rawKey, rawVal] of Object.entries(patch)) {
        const col = resolveAllowedColumn(schema, rawKey);
        if (!col || col === 'id') continue;
        params.push(coerceParamValue(schema, col, rawVal));
        const castSuffix = schema.jsonbColumns.has(col)
          ? '::jsonb'
          : schema.arrayColumns.has(col)
          ? '::text[]'
          : '';
        setParts.push(`${quoteIdent(col)} = $${params.length}${castSuffix}`);
      }

      if (setParts.length === 0) {
        return res.status(400).json({ error: { message: 'No valid columns provided for update.' } });
      }

      const where = buildWhereClause(schema, filters, params);
      if (where.error || !where.sql) {
        return res.status(400).json({
          error: { message: where.error || 'Filter condition is required for update.' },
        });
      }

      await pool.query(
        `UPDATE public.${tableName} SET ${setParts.join(', ')} ${where.sql}`,
        params
      );

      return res.status(200).json({ data: null, error: null });
    }

    if (operation === 'delete') {
      const params: any[] = [];
      const where = buildWhereClause(schema, filters, params);
      if (where.error || !where.sql) {
        return res.status(400).json({
          error: { message: where.error || 'Filter condition is required for delete.' },
        });
      }

      await pool.query(`DELETE FROM public.${tableName} ${where.sql}`, params);
      return res.status(200).json({ data: null, error: null });
    }

    return res.status(400).json({ error: { message: `Unsupported operation: ${operation}` } });
  } catch (err: any) {
    console.error(`[api/neon/query] Error on ${tableName}.${operation}:`, err?.message);
    return res.status(200).json({
      data: null,
      count: null,
      error: {
        message: err?.message || 'Secondary database query error',
        code: err?.code || 'NEON_QUERY_ERROR',
      },
    });
  }
}
