# Lookahead Pagination Guideline (26-Row / Non-Full Table Scan Standard)

**Scope:** All paginated lists, search tables, and picker modals backed by Supabase PostgreSQL (`library_items` and large collections).  
**Related Docs:** `GUIDANCE/FetchingRule.md`, `GUIDELINE/CALM_ENTERPRISE_UI_UX_GUIDELINE.md`.

---

## 1. Core Principle: Zero Full Table Scans & Zero `COUNT(*)`

On unlimited collections that can scale to millions of rows:
1. **NEVER** run `select('*', { count: 'exact' })` for standard paginated views or search pickers. Computing exact total counts across millions of filtered rows causes unnecessary sequential/index scans and degrades latency.
2. **NEVER** pull thousands of rows into browser memory (e.g., `.limit(5000)`) to filter, match authors, or sort in JavaScript.
3. **ALWAYS** push search predicates, filters, sorting, and pagination down to PostgreSQL using the **`limit + 1` Lookahead Pattern** (for example, `limit = 25` -> fetch **26** rows).

---

## 2. The `limit + 1` (26-Row) Lookahead Algorithm

For a requested page size `limit` (default `25` from `src/logic/services/fetchingCenter.ts`):

1. **Compute Range:**
   - `from = (page - 1) * limit`
   - `to = from + limit` *(inclusive in PostgREST `.range(from, to)`, requesting `limit + 1` = **26** rows)*
   - Page 1 fetches rows `0..25` (26 rows).
   - Page 2 fetches rows `25..50` (26 rows), skipping all rows displayed on Page 1.
   - Page `N` fetches rows `(N-1)*25 .. N*25` (26 rows).
2. **Determine `hasMore` Without `COUNT(*)`:**
   - `hasMore = fetchedData.length > limit`
   - Return `items = hasMore ? fetchedData.slice(0, limit) : fetchedData` (at most **25** items rendered per page).
3. **Deterministic Ordering:**
   - Always combine the primary `.order(dbSortKey, { ascending })` with a unique tie-breaker `.order('id', { ascending: true })` so rows with identical timestamps or sort values never shift or duplicate across page boundaries.

---

## 3. Unlimited-Row Database Search Standard

When `search` is non-empty:
1. Rely on database-maintained composite search columns and indexes (e.g., `search_all` maintained by `library_items_search_vector_trigger` and indexed with GIN `pg_trgm`), NOT client-side array scans.
2. Apply search predicates directly in Supabase `.or(...)` filters before `.order(...)` and `.range(from, to)`:
   - Single or multi-token queries match against `search_all`, `title`, `abstract`, and `year`.
   - Every search page strictly fetches at most **26 rows** (`limit + 1`), allowing searching across **unlimited** library rows without arbitrary ceilings (no `.limit(1000)` or `.limit(5000)`).

---

## 4. UI Pagination Footer Standard

1. **No `"of Z"` Total Records:** Never display `"Showing X to Y of Z"` on lookahead-paginated tables or modals.
2. **Lookahead Range Label (Optional/Safe):** `"Showing X to Y"` (when shown, e.g., in `StandardTableFooter`) is calculated purely client-side from `currentPage`, `itemsPerPage`, and the current page's returned row count — **zero extra DB queries**.
3. **Navigation Controls:**
   - **`Prev` button:** Shown/enabled when `currentPage > 1`.
   - **`Next` button:** Rendered **only when `hasMore === true`** (`canGoNext`). When `!hasMore` (no 26th lookahead row exists), omit/hide the `Next` button rather than rendering a dead/disabled `Next` button.
