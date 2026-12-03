import fs from 'fs';
import path from 'path';
import {
  applyAuthenticatedCors,
  isRequestAuthenticated,
  resolveNeonDatabaseUrl,
  supabaseRestRequest,
} from './_utils/serverSecurity';
import {
  coerceParamValue,
  getNeonPool,
  quoteIdent,
  RESEARCH_TABLE_SCHEMAS,
  RESEARCH_TABLES_MIGRATION_ORDER,
  SECONDARY_SQL_FILES,
} from './_utils/neonSchema';

export interface TableMigrationResult {
  tableName: string;
  sourceCount: number;
  migratedCount: number;
  targetCount: number;
  verified: boolean;
}

export default async function handler(req: any, res: any) {
  if (!applyAuthenticatedCors(req, res, 'POST, OPTIONS')) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ status: 'error', message: 'Authentication required.' });
  }

  const body = req.body || {};
  const action = String(body.action || 'migrate').toLowerCase();
  const neonUri = await resolveNeonDatabaseUrl(String(body.neonUri || ''));

  if (!neonUri) {
    return res.status(400).json({
      status: 'error',
      message: 'Secondary Neon database URI is not configured.',
    });
  }

  const pool = getNeonPool(neonUri);

  try {
    if (action === 'migrate') {
      // Ensure secondary tables exist idempotently before copying
      const dbDir = path.resolve(process.cwd(), 'database');
      for (const sqlFile of SECONDARY_SQL_FILES) {
        const fullPath = path.join(dbDir, sqlFile);
        if (fs.existsSync(fullPath)) {
          const sql = fs.readFileSync(fullPath, 'utf8');
          await pool.query(sql);
        }
      }

      const results: TableMigrationResult[] = [];
      let allVerified = true;

      for (const tableName of RESEARCH_TABLES_MIGRATION_ORDER) {
        const schema = RESEARCH_TABLE_SCHEMAS[tableName];
        const colListSql = schema.columns.map(quoteIdent).join(', ');

        let offset = 0;
        const pageSize = 200;
        let sourceTotal = 0;
        let copied = 0;

        while (true) {
          const pageRes = await supabaseRestRequest(
            `${tableName}?select=*&order=id.asc&limit=${pageSize}&offset=${offset}`,
            { headers: { Prefer: 'count=exact' } }
          );

          if (!pageRes.ok) {
            throw new Error(`Failed reading "${tableName}" from Supabase: ${pageRes.errorText}`);
          }

          const rows = Array.isArray(pageRes.data) ? pageRes.data : [];
          if (rows.length === 0) break;

          sourceTotal += rows.length;

          // Upsert chunk into Neon
          const params: any[] = [];
          const rowPlaceholders: string[] = [];
          for (const row of rows) {
            const vals: string[] = [];
            for (const col of schema.columns) {
              params.push(coerceParamValue(schema, col, row[col]));
              const castSuffix = schema.jsonbColumns.has(col)
                ? '::jsonb'
                : schema.arrayColumns.has(col)
                ? '::text[]'
                : '';
              vals.push(`$${params.length}${castSuffix}`);
            }
            rowPlaceholders.push(`(${vals.join(', ')})`);
          }

          const updateCols = schema.columns
            .filter((c) => c !== 'id')
            .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
            .join(', ');

          await pool.query(
            `INSERT INTO public.${tableName} (${colListSql}) VALUES ${rowPlaceholders.join(', ')} ON CONFLICT (id) DO UPDATE SET ${updateCols}`,
            params
          );

          copied += rows.length;
          if (rows.length < pageSize) break;
          offset += pageSize;
        }

        const targetCountRes = await pool.query(
          `SELECT COUNT(*)::int AS total FROM public.${tableName}`
        );
        const targetCount = Number(targetCountRes.rows[0]?.total || 0);
        const verified = targetCount >= sourceTotal;
        if (!verified) allVerified = false;

        results.push({
          tableName,
          sourceCount: sourceTotal,
          migratedCount: copied,
          targetCount,
          verified,
        });
      }

      if (allVerified) {
        await supabaseRestRequest('system_db_config?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: {
            id: 'default',
            last_migrated_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            updated_datetime: new Date().toISOString(),
          },
        }).catch(() => {});
      }

      return res.status(200).json({
        status: allVerified ? 'success' : 'partial',
        allVerified,
        results,
        migratedAt: new Date().toISOString(),
      });
    }

    if (action === 'cleanup_supabase') {
      // Strictly verify Neon has >= Supabase row count for EVERY table before deleting from Supabase
      const verification: TableMigrationResult[] = [];
      for (const tableName of RESEARCH_TABLES_MIGRATION_ORDER) {
        let supaCount = 0;
        let offset = 0;
        const pageSize = 1000;
        while (true) {
          const supaIdsRes = await supabaseRestRequest(
            `${tableName}?select=id&order=id.asc&limit=${pageSize}&offset=${offset}`
          );
          if (!supaIdsRes.ok) {
            throw new Error(`Cannot inspect Supabase "${tableName}": ${supaIdsRes.errorText}`);
          }
          const pageRows = Array.isArray(supaIdsRes.data) ? supaIdsRes.data : [];
          supaCount += pageRows.length;
          if (pageRows.length < pageSize) break;
          offset += pageSize;
        }
        const neonCountRes = await pool.query(
          `SELECT COUNT(*)::int AS total FROM public.${tableName}`
        );
        const neonCount = Number(neonCountRes.rows[0]?.total || 0);
        const verified = neonCount >= supaCount;
        verification.push({
          tableName,
          sourceCount: supaCount,
          migratedCount: 0,
          targetCount: neonCount,
          verified,
        });

        if (!verified) {
          return res.status(409).json({
            status: 'error',
            message: `Safety abort: Neon table "${tableName}" (${neonCount}) has fewer rows than Supabase (${supaCount}). Run Migrate again first.`,
            results: verification,
          });
        }
      }

      // Safe to delete in child-first dependency order
      const deleteOrder = [
        'review_themes',
        'library_study_cards',
        'review_items',
        'review_projects',
        'brainstorming',
        'saved_literature',
      ];
      for (const tableName of deleteOrder) {
        await supabaseRestRequest(`${tableName}?id=neq.__none__`, {
          method: 'DELETE',
        });
      }

      return res.status(200).json({
        status: 'success',
        message: 'Verified & cleaned migrated research rows from Supabase DB #1.',
        results: verification,
      });
    }

    return res.status(400).json({ status: 'error', message: `Unsupported action: ${action}` });
  } catch (err: any) {
    console.error('[api/db-migrate] Error:', err);
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Migration operation failed.',
    });
  }
}
