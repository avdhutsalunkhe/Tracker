-- ==============================================================================
-- Tracker v2 Migration: Cloud Sync for Existing localStorage + New Features
-- Run this in your Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- 1. GENERIC USER KV SYNC (Migrates existing localStorage items cleanly)
-- Keys: 'music_playlists', 'music_playback', 'dsa_leetcode_solved', 'dsa_cf_solved',
--       'news_saved', 'reader_progress', 'reader_highlights', 'keybindings', 'handles',
--       'external_storage_config'
CREATE TABLE IF NOT EXISTS public.user_cloud_state (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    state_key TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, state_key)
);

CREATE INDEX IF NOT EXISTS idx_user_cloud_state_user_key
    ON public.user_cloud_state (user_id, state_key);

-- 2. DAILY CHECK-INS (Mood, Energy, Sleep, 1 Win Today)
CREATE TABLE IF NOT EXISTS public.daily_checkins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    checkin_date DATE NOT NULL,
    mood INT CHECK (mood BETWEEN 1 AND 5),
    energy INT CHECK (energy BETWEEN 1 AND 5),
    sleep_hours NUMERIC(4,2),
    daily_win TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, checkin_date)
);

-- 3. MOVIE / LECTURE HISTORY + TIMESTAMPED NOTES & FRAME CAPTURES
CREATE TABLE IF NOT EXISTS public.movie_watch_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    video_url TEXT NOT NULL,
    title TEXT NOT NULL,
    last_time_sec NUMERIC(10,2) NOT NULL DEFAULT 0,
    notes JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, video_url)
);

-- 4. JOB APPLICATION KANBAN
CREATE TABLE IF NOT EXISTS public.job_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    company TEXT NOT NULL,
    role TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'Wishlist',
    next_date DATE,
    linked_topics TEXT[] DEFAULT '{}',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. AI PROMPT & CODE SNIPPET VAULT
CREATE TABLE IF NOT EXISTS public.ai_snippets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Prompt',
    content TEXT NOT NULL,
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. SM-2 SPACED REPETITION COLUMNS ON EXISTING FLASHCARDS (if table exists)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'flashcards'
    ) THEN
        ALTER TABLE public.flashcards ADD COLUMN IF NOT EXISTS sm2_interval INT NOT NULL DEFAULT 1;
        ALTER TABLE public.flashcards ADD COLUMN IF NOT EXISTS sm2_ease NUMERIC(4,2) NOT NULL DEFAULT 2.5;
        ALTER TABLE public.flashcards ADD COLUMN IF NOT EXISTS next_review_date DATE;
    END IF;
END $$;

-- 7. ENABLE ROW LEVEL SECURITY (RLS) ON ALL NEW TABLES
ALTER TABLE public.user_cloud_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movie_watch_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_snippets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_cloud_state_own" ON public.user_cloud_state;
CREATE POLICY "user_cloud_state_own" ON public.user_cloud_state
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "daily_checkins_own" ON public.daily_checkins;
CREATE POLICY "daily_checkins_own" ON public.daily_checkins
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "movie_watch_items_own" ON public.movie_watch_items;
CREATE POLICY "movie_watch_items_own" ON public.movie_watch_items
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "job_applications_own" ON public.job_applications;
CREATE POLICY "job_applications_own" ON public.job_applications
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ai_snippets_own" ON public.ai_snippets;
CREATE POLICY "ai_snippets_own" ON public.ai_snippets
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 8. ENABLE SUPABASE REALTIME FOR LIVE NO-REFRESH UPDATES
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'user_cloud_state', 'daily_checkins', 'movie_watch_items',
        'job_applications', 'ai_snippets', 'daily_tasks', 'daily_habits',
        'habit_logs', 'gate_subjects', 'gate_topics', 'gate_revisions',
        'study_sessions', 'mock_tests', 'mistakes_log', 'flashcards',
        'timetable_blocks', 'allotted_slots'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END LOOP;
END $$;
