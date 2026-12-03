/**
 * Shared resilient column-projection helper for Supabase PostgREST queries.
 * Prevents runtime crashes if a schema migration has not yet added newer columns
 * by stripping missing columns (`42703` / `PGRST204`) and retrying automatically.
 */

export const isSupabaseColumnMismatchError = (error: any): boolean => {
  if (!error) return false;
  if (error.code === 'PGRST204' || error.code === '42703') return true;
  const msg = String(error.message || '').toLowerCase();
  return (
    msg.includes('column') &&
    (msg.includes('does not exist') ||
      msg.includes('schema cache') ||
      msg.includes('could not find'))
  );
};

export const extractMissingSupabaseColumnName = (error: any): string | null => {
  const combined = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  const pgrstMatch = combined.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = combined.match(
    /column ["']?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)["']?(?: of relation ["']?[a-zA-Z0-9_]+["']?)? does not exist/i
  );
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
};

export const stripSupabaseColumnFromCsv = (
  columnsCsv: string,
  missingCol: string
): string | null => {
  const lowerTarget = missingCol.toLowerCase();
  const cols = columnsCsv
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const filtered = cols.filter((c) => c.toLowerCase() !== lowerTarget);
  if (filtered.length === cols.length || filtered.length === 0) return null;
  return filtered.join(',');
};

export const executeResilientSelect = async <T = any>(
  columnsCsv: string,
  runQuery: (activeColumns: string) => Promise<{
    data: T[] | null;
    count?: number | null;
    error: any;
  }>,
  maxAttempts: number = 6
): Promise<{ data: T[] | null; count?: number | null; error: any }> => {
  let activeColumns = columnsCsv;
  let lastResult: { data: T[] | null; count?: number | null; error: any } = {
    data: null,
    count: null,
    error: null,
  };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const result = await runQuery(activeColumns);
    lastResult = result;
    if (!result.error) {
      return result;
    }

    if (isSupabaseColumnMismatchError(result.error)) {
      const missingCol = extractMissingSupabaseColumnName(result.error);
      if (missingCol) {
        const nextCols = stripSupabaseColumnFromCsv(activeColumns, missingCol);
        if (nextCols) {
          activeColumns = nextCols;
          continue;
        }
      }
    }

    return result;
  }

  return lastResult;
};
