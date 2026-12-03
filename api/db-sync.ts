import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { SECONDARY_SQL_FILES } from './_utils/neonSchema';
import {
  applyAuthenticatedCors,
  isRequestAuthenticated,
  resolveNeonDatabaseUrl,
} from './_utils/serverSecurity';

export interface ParsedColumnDef {
  name: string;
  rawName: string;
  definition: string;
  baseType: string;
}

export interface ParsedTableBlueprint {
  tableName: string;
  sourceFiles: string[];
  columns: ParsedColumnDef[];
  explicitDrops: string[];
}

export interface TableSyncStatus {
  tableName: string;
  sourceFiles: string[];
  existsInDb: boolean;
  status: 'SYNCED' | 'MISSING_TABLE' | 'NEEDS_MIGRATION';
  rowCount: number;
  expectedColumnsCount: number;
  liveColumnsCount: number;
  missingColumns: Array<{ name: string; definition: string }>;
  extraColumns: string[];
}

const ORDERED_SQL_FILES = [
  'access.sql',
  'profiles.sql',
  'app_api_keys.sql',
  'storage_nodes.sql',
  'ping_monitoring.sql',
  'connection_test.sql',
  'system_db_config.sql',
  'push_notifications.sql',
  'library_items.sql',
  'library_folders.sql',
  'library_learning_states.sql',
  'library_learning_sessions.sql',
  'questions.sql',
  'mindmap_data.sql',
  'library_annotations.sql',
  'consultations.sql',
  'notes.sql',
  'teaching_items.sql',
  'activities.sql',
  'saved_literature.sql',
  'brainstorming.sql',
  'publications.sql',
  'tracer_projects.sql',
  'literature_review.sql',
  'cv_documents.sql',
];

function getDatabaseDirectory(): string {
  return path.resolve(process.cwd(), 'database');
}

function listOrderedSqlFiles(dbDir: string, target: 'primary' | 'secondary' | 'all' = 'all'): string[] {
  if (!fs.existsSync(dbDir)) return [];
  const allSql = fs
    .readdirSync(dbDir)
    .filter((f) => f.toLowerCase().endsWith('.sql'));

  if (target === 'secondary') {
    return SECONDARY_SQL_FILES.filter((f) => allSql.includes(f));
  }

  const ordered: string[] = [];
  for (const preferred of ORDERED_SQL_FILES) {
    if (allSql.includes(preferred)) ordered.push(preferred);
  }
  const rest = allSql.filter((f) => !ordered.includes(f)).sort();
  return [...ordered, ...rest];
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => {
      let inSingle = false;
      let inDouble = false;
      for (let i = 0; i < line.length - 1; i++) {
        const ch = line[i];
        if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (ch === '-' && line[i + 1] === '-' && !inSingle && !inDouble) {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

function splitTopLevelComma(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
    } else if (!inSingle && !inDouble) {
      if (ch === '(') {
        depth++;
        current += ch;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
        current += ch;
      } else if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractBalancedParenBlock(sql: string, openParenIdx: number): { content: string; endIdx: number } | null {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let start = -1;

  for (let i = openParenIdx; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(') {
        if (depth === 0) start = i + 1;
        depth++;
      } else if (ch === ')') {
        depth--;
        if (depth === 0) {
          return { content: sql.slice(start, i), endIdx: i };
        }
      }
    }
  }
  return null;
}

function normalizeIdentifier(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    return cleaned.slice(1, -1);
  }
  return cleaned.toLowerCase();
}

function quoteIdentifierIfNeeded(rawName: string): string {
  const clean = rawName.trim().replace(/^"|"$/g, '');
  if (/[A-Z]/.test(clean) || /[^a-z0-9_]/.test(clean)) {
    return `"${clean}"`;
  }
  return clean;
}

function parseSqlBlueprints(
  dbDir: string,
  target: 'primary' | 'secondary' | 'all' = 'all'
): {
  files: Array<{ filename: string; sql: string }>;
  tables: Map<string, ParsedTableBlueprint>;
} {
  const orderedFiles = listOrderedSqlFiles(dbDir, target);
  const files: Array<{ filename: string; sql: string }> = [];
  const tables = new Map<string, ParsedTableBlueprint>();

  const ensureTable = (rawTableName: string, filename: string): ParsedTableBlueprint => {
    const tableName = normalizeIdentifier(rawTableName.replace(/^public\./i, ''));
    let entry = tables.get(tableName);
    if (!entry) {
      entry = {
        tableName,
        sourceFiles: [],
        columns: [],
        explicitDrops: [],
      };
      tables.set(tableName, entry);
    }
    if (!entry.sourceFiles.includes(filename)) {
      entry.sourceFiles.push(filename);
    }
    return entry;
  };

  const upsertColumn = (table: ParsedTableBlueprint, rawColIdent: string, defText: string) => {
    const colName = normalizeIdentifier(rawColIdent);
    if (!colName) return;
    const baseType = defText.trim().split(/\s+/)[0]?.toUpperCase() || 'TEXT';
    const existingIdx = table.columns.findIndex((c) => c.name === colName);
    const parsed: ParsedColumnDef = {
      name: colName,
      rawName: rawColIdent.trim(),
      definition: defText.trim(),
      baseType,
    };
    if (existingIdx >= 0) {
      table.columns[existingIdx] = parsed;
    } else {
      table.columns.push(parsed);
    }
  };

  for (const filename of orderedFiles) {
    const fullPath = path.join(dbDir, filename);
    const rawSql = fs.readFileSync(fullPath, 'utf8');
    files.push({ filename, sql: rawSql });

    const cleanSql = stripSqlComments(rawSql);

    // 1. Parse CREATE TABLE [IF NOT EXISTS] [public.]tableName (...)
    const createRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?("[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gi;
    let createMatch: RegExpExecArray | null;
    while ((createMatch = createRegex.exec(cleanSql)) !== null) {
      const table = ensureTable(createMatch[1], filename);
      const parenIdx = cleanSql.indexOf('(', createMatch.index + createMatch[0].length - 1);
      const block = extractBalancedParenBlock(cleanSql, parenIdx);
      if (!block) continue;

      const items = splitTopLevelComma(block.content);
      for (const item of items) {
        const trimmed = item.trim();
        if (/^(CONSTRAINT|PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CHECK|EXCLUDE)\b/i.test(trimmed)) {
          continue;
        }
        const colMatch = trimmed.match(/^("[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+([\s\S]+)$/);
        if (colMatch) {
          upsertColumn(table, colMatch[1], colMatch[2]);
        }
      }
    }

    // 2. Parse ALTER TABLE [public.]tableName ADD COLUMN [IF NOT EXISTS] colName definition;
    const addColRegex = /ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?("[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?("[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+([^;]+);/gi;
    let addMatch: RegExpExecArray | null;
    while ((addMatch = addColRegex.exec(cleanSql)) !== null) {
      const table = ensureTable(addMatch[1], filename);
      upsertColumn(table, addMatch[2], addMatch[3]);
    }

    // 3. Parse explicit ALTER TABLE ... DROP COLUMN [IF EXISTS] colName;
    const dropColRegex = /ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?("[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+DROP\s+(?:COLUMN\s+)?(?:IF\s+EXISTS\s+)?("[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)/gi;
    let dropMatch: RegExpExecArray | null;
    while ((dropMatch = dropColRegex.exec(cleanSql)) !== null) {
      const table = ensureTable(dropMatch[1], filename);
      const colName = normalizeIdentifier(dropMatch[2]);
      table.columns = table.columns.filter((c) => c.name !== colName);
      if (!table.explicitDrops.includes(colName)) {
        table.explicitDrops.push(colName);
      }
    }
  }

  return { files, tables };
}

function sanitizeAddColumnDefinition(def: string): string {
  // Remove PRIMARY KEY inline modifier if adding via ALTER TABLE ADD COLUMN IF NOT EXISTS
  return def.replace(/\bPRIMARY\s+KEY\b/gi, '').replace(/\s+/g, ' ').trim();
}

function extractProjectRefFromUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const match = rawUrl.trim().match(/^https?:\/\/([a-z0-9-]+)\.supabase\./i);
  return match ? match[1] : '';
}

interface SqlExecutor {
  mode: 'management_api' | 'postgres_uri';
  query: (sql: string) => Promise<any[]>;
  close: () => Promise<void>;
}

async function createExecutor(params: {
  accessToken?: string;
  projectRef?: string;
  databaseUrl?: string;
}): Promise<SqlExecutor> {
  const cleanDbUrl = (params.databaseUrl || '').trim();
  const cleanToken = (params.accessToken || '').trim();
  const cleanRef = (params.projectRef || '').trim();

  if (cleanToken && cleanRef) {
    return {
      mode: 'management_api',
      query: async (sql: string) => {
        const endpoint = `https://api.supabase.com/v1/projects/${encodeURIComponent(cleanRef)}/database/query`;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ query: sql }),
          signal: AbortSignal.timeout(45000),
        });

        const rawText = await response.text();
        let parsed: any = null;
        try {
          parsed = rawText ? JSON.parse(rawText) : [];
        } catch {
          parsed = rawText;
        }

        if (!response.ok) {
          const msg =
            parsed?.message ||
            parsed?.error ||
            (typeof parsed === 'string' && parsed) ||
            `Supabase Management API error (HTTP ${response.status})`;
          throw new Error(msg);
        }

        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.result)) return parsed.result;
        return [];
      },
      close: async () => {},
    };
  }

  if (cleanDbUrl) {
    const pool = new Pool({
      connectionString: cleanDbUrl,
      ssl: { rejectUnauthorized: false },
      max: 3,
      connectionTimeoutMillis: 12000,
    });

    // Test connection immediately
    const client = await pool.connect();
    client.release();

    return {
      mode: 'postgres_uri',
      query: async (sql: string) => {
        const res = await pool.query(sql);
        if (Array.isArray(res)) {
          return res[res.length - 1]?.rows || [];
        }
        return res?.rows || [];
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  throw new Error(
    'No database admin credential configured. Provide either a Supabase Access Token (sbp_...) + Project Ref, or a PostgreSQL Connection URI.'
  );
}

async function inspectLiveSchema(
  executor: SqlExecutor,
  blueprints: Map<string, ParsedTableBlueprint>
): Promise<{
  tables: TableSyncStatus[];
  unmanagedTables: Array<{ tableName: string; rowCount: number }>;
}> {
  const colRows = await executor.query(`
    SELECT
      t.table_name,
      c.column_name,
      c.data_type,
      c.udt_name,
      COALESCE(s.n_live_tup, 0)::bigint AS row_estimate
    FROM information_schema.tables t
    LEFT JOIN information_schema.columns c
      ON c.table_schema = t.table_schema
     AND c.table_name = t.table_name
    LEFT JOIN pg_stat_user_tables s
      ON s.schemaname = t.table_schema
     AND s.relname = t.table_name
    WHERE t.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
    ORDER BY t.table_name, c.ordinal_position;
  `);

  const liveTablesMap = new Map<string, { cols: string[]; rowCount: number }>();
  for (const row of colRows) {
    const tName = String(row.table_name || '');
    if (!tName) continue;
    let entry = liveTablesMap.get(tName);
    if (!entry) {
      entry = {
        cols: [],
        rowCount: Number(row.row_estimate || 0),
      };
      liveTablesMap.set(tName, entry);
    }
    if (row.column_name) {
      entry.cols.push(String(row.column_name));
    }
  }

  const tables: TableSyncStatus[] = [];
  for (const [tableName, blueprint] of blueprints.entries()) {
    const live = liveTablesMap.get(tableName);
    if (!live) {
      tables.push({
        tableName,
        sourceFiles: blueprint.sourceFiles,
        existsInDb: false,
        status: 'MISSING_TABLE',
        rowCount: 0,
        expectedColumnsCount: blueprint.columns.length,
        liveColumnsCount: 0,
        missingColumns: blueprint.columns.map((c) => ({
          name: c.name,
          definition: c.definition,
        })),
        extraColumns: [],
      });
      continue;
    }

    const expectedSet = new Set(blueprint.columns.map((c) => c.name));
    const liveSet = new Set(live.cols);

    const missingColumns = blueprint.columns
      .filter((c) => !liveSet.has(c.name))
      .map((c) => ({
        name: c.name,
        definition: c.definition,
      }));

    const extraColumns = live.cols.filter((col) => !expectedSet.has(col) && col !== 'id');

    tables.push({
      tableName,
      sourceFiles: blueprint.sourceFiles,
      existsInDb: true,
      status: missingColumns.length > 0 || extraColumns.length > 0 ? 'NEEDS_MIGRATION' : 'SYNCED',
      rowCount: live.rowCount,
      expectedColumnsCount: blueprint.columns.length,
      liveColumnsCount: live.cols.length,
      missingColumns,
      extraColumns,
    });
  }

  const unmanagedTables: Array<{ tableName: string; rowCount: number }> = [];
  for (const [liveName, liveInfo] of liveTablesMap.entries()) {
    if (!blueprints.has(liveName)) {
      unmanagedTables.push({
        tableName: liveName,
        rowCount: liveInfo.rowCount,
      });
    }
  }

  return { tables, unmanagedTables };
}

export default async function handler(req: any, res: any) {
  if (!applyAuthenticatedCors(req, res, 'GET, POST, OPTIONS')) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const body = req.method === 'POST' ? req.body || {} : req.query || {};
  const action = String(body.action || 'status').toLowerCase();
  if (action === 'sync' && !isRequestAuthenticated(req)) {
    return res.status(401).json({
      status: 'error',
      message: 'Authentication required to execute database schema synchronization.',
    });
  }
  const rawTarget = String(body.target || 'primary').toLowerCase();
  const target: 'primary' | 'secondary' | 'all' =
    rawTarget === 'secondary' ? 'secondary' : rawTarget === 'all' ? 'all' : 'primary';

  const envSupabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const envProjectRef = extractProjectRefFromUrl(envSupabaseUrl);
  const envHasAccessToken = Boolean((process.env.SUPABASE_ACCESS_TOKEN || '').trim());
  const envHasDatabaseUrl = Boolean(
    target === 'secondary'
      ? (process.env.NEON_DATABASE_URL || process.env.SECONDARY_DATABASE_URL || '').trim()
      : (process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || '').trim()
  );

  const inputSupabaseUrl = String(body.supabaseUrl || envSupabaseUrl || '').trim();
  const resolvedProjectRef =
    target === 'secondary'
      ? ''
      : String(body.projectRef || '').trim() ||
        extractProjectRefFromUrl(inputSupabaseUrl) ||
        envProjectRef;

  const resolvedAccessToken =
    target === 'secondary'
      ? ''
      : String(body.accessToken || '').trim() ||
        String(process.env.SUPABASE_ACCESS_TOKEN || '').trim();

  const resolvedDatabaseUrl =
    target === 'secondary'
      ? await resolveNeonDatabaseUrl(String(body.databaseUrl || '').trim())
      : String(body.databaseUrl || '').trim() ||
        String(process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || '').trim();

  const dbDir = getDatabaseDirectory();
  const { files, tables: blueprints } = parseSqlBlueprints(dbDir, target);

  const capabilities = {
    target,
    supabaseUrlDetected: Boolean(inputSupabaseUrl),
    projectRef: resolvedProjectRef,
    envHasAccessToken: target === 'secondary' ? false : envHasAccessToken,
    envHasDatabaseUrl,
    canExecute: Boolean((resolvedAccessToken && resolvedProjectRef) || resolvedDatabaseUrl),
    managedFilesCount: files.length,
    managedTablesCount: blueprints.size,
  };

  const blueprintList: TableSyncStatus[] = Array.from(blueprints.values()).map((bp) => ({
    tableName: bp.tableName,
    sourceFiles: bp.sourceFiles,
    existsInDb: false,
    status: 'MISSING_TABLE',
    rowCount: 0,
    expectedColumnsCount: bp.columns.length,
    liveColumnsCount: 0,
    missingColumns: bp.columns.map((c) => ({ name: c.name, definition: c.definition })),
    extraColumns: [],
  }));

  if (!capabilities.canExecute) {
    if (action === 'sync') {
      return res.status(400).json({
        status: 'error',
        message:
          target === 'secondary'
            ? 'Secondary Neon PostgreSQL URI is required. Configure it above or in NEON_DATABASE_URL.'
            : 'Database admin credential is required. Enter your Supabase Personal Access Token (sbp_...) or PostgreSQL Connection URI.',
        capabilities,
        tables: blueprintList,
      });
    }

    return res.status(200).json({
      status: 'unconfigured',
      message:
        target === 'secondary'
          ? 'Configure a Secondary Neon PostgreSQL URI to inspect and sync Research Workbench tables.'
          : 'Connect a Supabase Access Token or PostgreSQL URI to inspect and sync live database tables.',
      capabilities,
      tables: blueprintList,
      unmanagedTables: [],
    });
  }

  let executor: SqlExecutor | null = null;
  try {
    executor = await createExecutor({
      accessToken: resolvedAccessToken,
      projectRef: resolvedProjectRef,
      databaseUrl: resolvedDatabaseUrl,
    });

    if (action === 'status') {
      const inspection = await inspectLiveSchema(executor, blueprints);
      return res.status(200).json({
        status: 'success',
        mode: executor.mode,
        capabilities,
        ...inspection,
      });
    }

    if (action === 'sync') {
      const pruneExtraColumns = Boolean(body.pruneExtraColumns);
      const dropTables: string[] = Array.isArray(body.dropTables)
        ? body.dropTables.map((t: any) => String(t).trim()).filter(Boolean)
        : [];

      const logs: string[] = [];
      const warnings: string[] = [];

      // 1. Inspect pre-sync state
      const before = await inspectLiveSchema(executor, blueprints);

      // 2. Execute canonical idempotent SQL files in dependency order
      for (const file of files) {
        try {
          await executor.query(file.sql);
          logs.push(`Applied ${file.filename}`);
        } catch (fileErr: any) {
          warnings.push(`${file.filename}: ${fileErr?.message || 'Partial execution warning'}`);
        }
      }

      // 3. Re-inspect and auto-add any new columns declared in CREATE TABLE that did not have standalone ALTER TABLE lines
      const mid = await inspectLiveSchema(executor, blueprints);
      for (const tbl of mid.tables) {
        const bp = blueprints.get(tbl.tableName);
        if (!bp) continue;

        for (const miss of tbl.missingColumns) {
          const colSpec = bp.columns.find((c) => c.name === miss.name);
          if (!colSpec) continue;
          const colIdent = quoteIdentifierIfNeeded(colSpec.rawName);
          const cleanDef = sanitizeAddColumnDefinition(colSpec.definition);
          if (!cleanDef) continue;

          try {
            await executor.query(
              `ALTER TABLE public."${tbl.tableName}" ADD COLUMN IF NOT EXISTS ${colIdent} ${cleanDef};`
            );
            logs.push(`Added column ${tbl.tableName}.${colSpec.name}`);
          } catch (colErr: any) {
            // Retry nullable without NOT NULL constraint in case existing rows conflict
            const relaxedDef = cleanDef.replace(/\bNOT\s+NULL\b/gi, '').trim();
            try {
              await executor.query(
                `ALTER TABLE public."${tbl.tableName}" ADD COLUMN IF NOT EXISTS ${colIdent} ${relaxedDef};`
              );
              logs.push(`Added nullable column ${tbl.tableName}.${colSpec.name} (preserving existing rows)`);
            } catch (retryErr: any) {
              warnings.push(`Column ${tbl.tableName}.${colSpec.name}: ${retryErr?.message || colErr?.message}`);
            }
          }
        }

        // Optional safe pruning of removed columns when user explicitly opts in
        if (pruneExtraColumns && tbl.extraColumns.length > 0) {
          for (const extraCol of tbl.extraColumns) {
            try {
              await executor.query(
                `ALTER TABLE public."${tbl.tableName}" DROP COLUMN IF EXISTS "${extraCol}";`
              );
              logs.push(`Dropped removed column ${tbl.tableName}.${extraCol}`);
            } catch (dropErr: any) {
              warnings.push(`Drop column ${tbl.tableName}.${extraCol}: ${dropErr?.message}`);
            }
          }
        }
      }

      // Optional explicit drop of selected unmanaged tables
      if (dropTables.length > 0) {
        const allowedToDrop = new Set(before.unmanagedTables.map((t) => t.tableName));
        for (const tName of dropTables) {
          if (!allowedToDrop.has(tName)) continue;
          try {
            await executor.query(`DROP TABLE IF EXISTS public."${tName}" CASCADE;`);
            logs.push(`Dropped unmanaged table ${tName}`);
          } catch (dropTblErr: any) {
            warnings.push(`Drop table ${tName}: ${dropTblErr?.message}`);
          }
        }
      }

      // 4. Reload PostgREST schema cache (Supabase Primary DB only; Neon has no PostgREST listener)
      if (target !== 'secondary') {
        try {
          await executor.query(`NOTIFY pgrst, 'reload schema';`);
          logs.push('Reloaded Supabase API schema cache');
        } catch (notifyErr: any) {
          warnings.push(`Schema cache notify warning: ${notifyErr?.message}`);
        }
      }

      const after = await inspectLiveSchema(executor, blueprints);

      return res.status(200).json({
        status: warnings.length > 0 ? 'partial' : 'success',
        mode: executor.mode,
        capabilities,
        logs,
        warnings,
        syncedAt: new Date().toISOString(),
        ...after,
      });
    }

    return res.status(400).json({ status: 'error', message: `Unsupported action: ${action}` });
  } catch (err: any) {
    console.error('[api/db-sync] Error:', err);
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to execute database synchronization.',
      capabilities,
      tables: blueprintList,
    });
  } finally {
    if (executor) {
      await executor.close().catch(() => {});
    }
  }
}
