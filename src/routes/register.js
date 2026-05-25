const express = require('express');
const router = express.Router();

const MIN_INTERVAL = 15; // minutes
const MAX_INTERVAL = 10080; // 1 week
const MAX_DURATION_DAYS = 30;

router.post('/', async (req, res) => {
  const { agent_id, url, method = 'GET', headers = {}, body, interval_minutes, duration_days = 7 } = req.body;

  if (!agent_id) return res.status(400).json({ error: 'agent_id is required' });
  if (!url) return res.status(400).json({ error: 'url is required' });
  if (!interval_minutes) return res.status(400).json({ error: 'interval_minutes is required' });
  if (!url.startsWith('https://') && !url.startsWith('http://')) return res.status(400).json({ error: 'url must be http/https' });
  if (interval_minutes < MIN_INTERVAL) return res.status(400).json({ error: `Minimum interval is ${MIN_INTERVAL} minutes` });
  if (interval_minutes > MAX_INTERVAL) return res.status(400).json({ error: `Maximum interval is ${MAX_INTERVAL} minutes (1 week)` });

  const days = Math.min(parseInt(duration_days) || 7, MAX_DURATION_DAYS);
  const expires_at = new Date(Date.now() + days * 86400000);
  const next_run_at = new Date(Date.now() + interval_minutes * 60000);

  const { supabase } = req.app.locals;
  const { data, error } = await supabase
    .from('cron_schedules')
    .insert([{ agent_id, url, method: method.toUpperCase(), headers, body, interval_minutes, expires_at, next_run_at }])
    .select()
    .single();

  if (error) return res.status(500).json({ error: 'Failed to register schedule', details: error.message });

  const executions_expected = Math.floor((days * 24 * 60) / interval_minutes);

  res.json({
    success: true,
    schedule_id: data.id,
    agent_id,
    url,
    method: data.method,
    interval_minutes,
    first_run_at: next_run_at.toISOString(),
    expires_at: expires_at.toISOString(),
    duration_days: days,
    executions_expected,
    message: `Schedule registered. Will call ${url} every ${interval_minutes} minutes for ${days} days (~${executions_expected} total executions).`
  });
});

module.exports = router;

router.get('/', (req, res) => {
  res.status(400).json({ error: 'Use POST to register a schedule. Required: agent_id, url, interval_minutes.' });
});
