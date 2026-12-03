-- ====================================================================
-- LIBRARY ANNOTATIONS TABLE (Supabase PostgreSQL / Zotero-Style PDF Layering)
-- Compliant with RULE[AGENTS_md], DatabaseRule.md, and StorageAndCollaborationRule.md
-- Idempotent and Re-runnable DDL Script with Parent-Child CASCADE
-- ====================================================================

CREATE TABLE IF NOT EXISTS library_annotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS library_id UUID;
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS page_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS type VARCHAR(32) NOT NULL DEFAULT 'highlight'; -- 'highlight' | 'underline' | 'area' | 'note' | 'draw'
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS color VARCHAR(32) NOT NULL DEFAULT '#FED400';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS rects JSONB NOT NULL DEFAULT '[]'::jsonb;     -- Array of normalized rects [{ x, y, width, height }] (0..1) or stroke points
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS selected_text TEXT DEFAULT '';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS comment TEXT DEFAULT '';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb; -- Multi-modal attachments [{ id, type: 'link'|'image'|'video', url, title }]

-- Standard Audit Trail Columns
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE library_annotations ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Foreign Key CASCADE to library_items(id)
ALTER TABLE library_annotations DROP CONSTRAINT IF EXISTS fk_library_annotations_library_items;
ALTER TABLE library_annotations 
    ADD CONSTRAINT fk_library_annotations_library_items 
    FOREIGN KEY (library_id) 
    REFERENCES library_items(id) 
    ON DELETE CASCADE 
    ON UPDATE CASCADE;

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_library_annotations_library_id ON library_annotations(library_id);
CREATE INDEX IF NOT EXISTS idx_library_annotations_page ON library_annotations(library_id, page_number);
CREATE INDEX IF NOT EXISTS idx_library_annotations_updated_at ON library_annotations(updated_at DESC);

-- Audit Timestamp Sync Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.library_annotations_audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := COALESCE(NEW.updated_datetime, NOW());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_library_annotations_audit ON library_annotations;
CREATE TRIGGER trg_library_annotations_audit
BEFORE INSERT OR UPDATE ON library_annotations
FOR EACH ROW EXECUTE FUNCTION public.library_annotations_audit_trigger();

-- Row Level Security (RLS) Isolation
ALTER TABLE library_annotations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Library Annotations" ON library_annotations;
CREATE POLICY "Isolasi Strict Library Annotations" ON library_annotations
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
