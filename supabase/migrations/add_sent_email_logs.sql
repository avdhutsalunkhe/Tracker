-- ==============================================================================
-- Single-Email Pre-send Lock & Deduplication Log
-- Ensures only ONE email is ever sent per task/digest across all devices/tabs.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.sent_email_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    dedup_key TEXT NOT NULL,
    email_type TEXT NOT NULL DEFAULT 'task_reminder',
    task_id TEXT,
    sent_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_sent_email_logs_user_date
    ON public.sent_email_logs (user_id, sent_date);

ALTER TABLE public.sent_email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own sent email logs" ON public.sent_email_logs;
CREATE POLICY "Users manage own sent email logs"
    ON public.sent_email_logs
    FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
