-- ==============================================================================
-- TABLE: profiles & child tables (Supabase PostgreSQL / User Profile Registry)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Parent-Child CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id TEXT PRIMARY KEY DEFAULT 'MAIN_USER',
    "fullName" TEXT DEFAULT '',
    "photoUrl" TEXT DEFAULT '',
    "photoFileId" TEXT DEFAULT '',
    "photoNodeUrl" TEXT DEFAULT '',
    "birthDate" TEXT DEFAULT '',
    address TEXT DEFAULT '',
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    "sintaId" TEXT DEFAULT '',
    "scopusId" TEXT DEFAULT '',
    "wosId" TEXT DEFAULT '',
    "googleScholarId" TEXT DEFAULT '',
    "jobTitle" TEXT DEFAULT '',
    affiliation TEXT DEFAULT '',
    "uniqueAppId" TEXT DEFAULT '',
    "socialMedia" TEXT DEFAULT '',

    -- Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

-- Child Table: education_history
CREATE TABLE IF NOT EXISTS public.education_history (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL DEFAULT 'MAIN_USER',
    level TEXT DEFAULT '',
    institution TEXT DEFAULT '',
    major TEXT DEFAULT '',
    degree TEXT DEFAULT '',
    "startYear" TEXT DEFAULT '',
    "endYear" TEXT DEFAULT '',
    status TEXT DEFAULT '',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.education_history ADD COLUMN IF NOT EXISTS status TEXT DEFAULT '';

ALTER TABLE public.education_history DROP CONSTRAINT IF EXISTS fk_education_profile;
ALTER TABLE public.education_history 
    ADD CONSTRAINT fk_education_profile 
    FOREIGN KEY (profile_id) 
    REFERENCES public.profiles(id) 
    ON DELETE CASCADE 
    ON UPDATE CASCADE;

-- Child Table: career_history
CREATE TABLE IF NOT EXISTS public.career_history (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL DEFAULT 'MAIN_USER',
    company TEXT DEFAULT '',
    position TEXT DEFAULT '',
    type TEXT DEFAULT '',
    "startDate" TEXT DEFAULT '',
    "endDate" TEXT DEFAULT '',
    location TEXT DEFAULT '',
    description TEXT DEFAULT '',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.career_history DROP CONSTRAINT IF EXISTS fk_career_profile;
ALTER TABLE public.career_history 
    ADD CONSTRAINT fk_career_profile 
    FOREIGN KEY (profile_id) 
    REFERENCES public.profiles(id) 
    ON DELETE CASCADE 
    ON UPDATE CASCADE;

-- Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Profiles" ON public.profiles;
CREATE POLICY "Isolasi Strict Profiles" ON public.profiles FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.education_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Education History" ON public.education_history;
CREATE POLICY "Isolasi Strict Education History" ON public.education_history FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.career_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Career History" ON public.career_history;
CREATE POLICY "Isolasi Strict Career History" ON public.career_history FOR ALL USING (true) WITH CHECK (true);
