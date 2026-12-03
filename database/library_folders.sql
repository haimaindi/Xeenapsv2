-- ==============================================================================
-- TABLES: library_folders & library_folder_items (Supabase PostgreSQL)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Explicit Foreign Key CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.library_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns for library_folders
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Untitled Folder';
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS parent_id UUID;
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS color VARCHAR(32) NOT NULL DEFAULT '#004A74';
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS search_all TEXT;
DROP INDEX IF EXISTS public.idx_library_folders_search_vector;
ALTER TABLE public.library_folders DROP COLUMN IF EXISTS search_vector;

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_folders ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Self-Referencing Parent-Child CASCADE (for nested folders)
ALTER TABLE public.library_folders DROP CONSTRAINT IF EXISTS fk_library_folders_parent;
ALTER TABLE public.library_folders
    ADD CONSTRAINT fk_library_folders_parent
    FOREIGN KEY (parent_id)
    REFERENCES public.library_folders(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Indexes for library_folders
CREATE INDEX IF NOT EXISTS idx_library_folders_parent_id ON public.library_folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_library_folders_pinned_updated ON public.library_folders(is_pinned DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_folders_pinned_created ON public.library_folders(is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_folders_pinned_name ON public.library_folders(is_pinned DESC, name ASC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_library_folders_search_all_trgm ON public.library_folders USING gin(search_all gin_trgm_ops);

-- Search Index (search_all) & Audit Timestamp Trigger for library_folders (Idempotent)
CREATE OR REPLACE FUNCTION public.library_folders_search_vector_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := CONCAT_WS(' ',
        COALESCE(NEW.name, ''),
        COALESCE(NEW.description, '')
    );

    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_library_folders_search_vector ON public.library_folders;
CREATE TRIGGER trg_library_folders_search_vector
BEFORE INSERT OR UPDATE ON public.library_folders
FOR EACH ROW EXECUTE FUNCTION public.library_folders_search_vector_trigger();

-- Row Level Security (RLS) for library_folders
ALTER TABLE public.library_folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Library Folders" ON public.library_folders;
CREATE POLICY "Isolasi Strict Library Folders" ON public.library_folders
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');


-- ==============================================================================
-- JUNCTION TABLE: library_folder_items (Many-to-Many Folder <-> LibraryItem)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.library_folder_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns for library_folder_items
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS folder_id UUID NOT NULL;
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS library_id UUID NOT NULL;
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS added_at TIMESTAMPTZ DEFAULT NOW();

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_folder_items ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Foreign Key CASCADEs
ALTER TABLE public.library_folder_items DROP CONSTRAINT IF EXISTS fk_library_folder_items_folder;
ALTER TABLE public.library_folder_items
    ADD CONSTRAINT fk_library_folder_items_folder
    FOREIGN KEY (folder_id)
    REFERENCES public.library_folders(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

ALTER TABLE public.library_folder_items DROP CONSTRAINT IF EXISTS fk_library_folder_items_library;
ALTER TABLE public.library_folder_items
    ADD CONSTRAINT fk_library_folder_items_library
    FOREIGN KEY (library_id)
    REFERENCES public.library_items(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Safe Unique Pair Constraint (prevents duplicate membership in same folder)
ALTER TABLE public.library_folder_items DROP CONSTRAINT IF EXISTS uq_library_folder_items_pair;
ALTER TABLE public.library_folder_items
    ADD CONSTRAINT uq_library_folder_items_pair
    UNIQUE (folder_id, library_id);

-- Indexes for fast membership lookup
CREATE INDEX IF NOT EXISTS idx_library_folder_items_folder_id ON public.library_folder_items(folder_id);
CREATE INDEX IF NOT EXISTS idx_library_folder_items_library_id ON public.library_folder_items(library_id);

-- Audit Trigger for library_folder_items (Idempotent)
CREATE OR REPLACE FUNCTION public.library_folder_items_audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    IF NEW.added_at IS NULL THEN
        NEW.added_at := NOW();
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_library_folder_items_audit ON public.library_folder_items;
CREATE TRIGGER trg_library_folder_items_audit
BEFORE INSERT OR UPDATE ON public.library_folder_items
FOR EACH ROW EXECUTE FUNCTION public.library_folder_items_audit_trigger();

-- Touch Parent Folder Updated Timestamp When Collections Enter or Leave Folder (Does NOT alter library_items)
CREATE OR REPLACE FUNCTION public.library_folder_items_touch_folder_trigger()
RETURNS TRIGGER AS $$
DECLARE
    target_folder_id UUID;
BEGIN
    target_folder_id := COALESCE(NEW.folder_id, OLD.folder_id);
    IF target_folder_id IS NOT NULL THEN
        UPDATE public.library_folders
        SET updated_at = NOW(),
            updated_datetime = NOW()
        WHERE id = target_folder_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_library_folder_items_touch_folder ON public.library_folder_items;
CREATE TRIGGER trg_library_folder_items_touch_folder
AFTER INSERT OR DELETE ON public.library_folder_items
FOR EACH ROW EXECUTE FUNCTION public.library_folder_items_touch_folder_trigger();

-- Row Level Security (RLS) for library_folder_items
ALTER TABLE public.library_folder_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Library Folder Items" ON public.library_folder_items;
CREATE POLICY "Isolasi Strict Library Folder Items" ON public.library_folder_items
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
