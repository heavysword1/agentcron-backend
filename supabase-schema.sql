CREATE TABLE IF NOT EXISTS cron_schedules (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_id TEXT NOT NULL,
  url TEXT NOT NULL,
  method TEXT DEFAULT 'GET',
  headers JSONB DEFAULT '{}',
  body TEXT,
  interval_minutes INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  next_run_at TIMESTAMPTZ NOT NULL,
  active BOOLEAN DEFAULT true,
  execution_count INTEGER DEFAULT 0,
  last_executed_at TIMESTAMPTZ,
  last_status_code INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cron_executions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  schedule_id UUID NOT NULL,
  executed_at TIMESTAMPTZ DEFAULT NOW(),
  status_code INTEGER,
  response_preview TEXT,
  success BOOLEAN,
  duration_ms INTEGER
);

-- Index for efficient polling
CREATE INDEX IF NOT EXISTS idx_cron_next_run ON cron_schedules(next_run_at) WHERE active = true;

ALTER TABLE cron_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE cron_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all" ON cron_schedules FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON cron_executions FOR ALL USING (true) WITH CHECK (true);
