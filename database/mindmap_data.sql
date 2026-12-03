-- ==============================================================================
-- Idempotent Migration: Add mindmap_data JSONB column to library_items
-- Architecture: Xeenaps PKM Mind Mapping Persistent Canvas
-- ==============================================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'library_items'
    ) THEN
        ALTER TABLE public.library_items 
        ADD COLUMN IF NOT EXISTS mindmap_data JSONB;

        ALTER TABLE public.library_items
        ADD COLUMN IF NOT EXISTS mindmap_json_id TEXT DEFAULT '';
        
        COMMENT ON COLUMN public.library_items.mindmap_data IS 'Fallback inline graph state of visual mind map when S3 is unconfigured (cleared once offloaded to mindmap_json_id)';
        COMMENT ON COLUMN public.library_items.mindmap_json_id IS 'Primary S3 shard key storing visual mind map graph JSON (mindmap_*.json)';
    END IF;
END $$;
