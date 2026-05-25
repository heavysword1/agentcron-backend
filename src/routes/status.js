const express = require('express');
const router = express.Router();

router.get('/', async (req, res) => {
  const { schedule_id, agent_id } = req.query;
  if (!schedule_id && !agent_id) return res.status(400).json({ error: 'schedule_id or agent_id is required' });

  const { supabase } = req.app.locals;
  let query = supabase.from('cron_schedules').select('*');
  if (schedule_id) query = query.eq('id', schedule_id);
  else query = query.eq('agent_id', agent_id).order('created_at', { ascending: false }).limit(20);

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  if (!data || data.length === 0) return res.status(404).json({ error: 'No schedules found' });

  const now = new Date();
  const schedules = data.map(s => ({
    schedule_id: s.id,
    agent_id: s.agent_id,
    url: s.url,
    method: s.method,
    interval_minutes: s.interval_minutes,
    active: s.active && new Date(s.expires_at) > now,
    execution_count: s.execution_count,
    last_executed_at: s.last_executed_at,
    last_status_code: s.last_status_code,
    next_run_at: s.next_run_at,
    expires_at: s.expires_at,
    expires_in_days: Math.max(0, Math.round((new Date(s.expires_at) - now) / 86400000))
  }));

  res.json({ success: true, schedules: schedule_id ? schedules[0] : schedules });
});

module.exports = router;
