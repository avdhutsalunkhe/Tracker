-- Schedule Supabase pg_cron + pg_net to trigger server-side SMTP task/slot reminders
-- every 5 minutes, even when the browser UI is completely closed.
-- Run this once in your Supabase SQL Editor (requires pg_cron & pg_net extensions enabled).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'tracker-smtp-study-reminders',
  '*/5 * * * *',
  $$
  SELECT net.http_get(
    url := 'https://avdhutsalunkhegatetracker.vercel.app/api/auto-runner?task=study-reminders'
  );
  $$
);
