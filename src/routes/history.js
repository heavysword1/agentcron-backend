const express = require('express');
const router = express.Router();

router.get('/', async (req, res) => {
  const { schedule_id, limit = 20 } = req.query;
  if (!schedule_id) return res.status(400).json({ error: 'schedule_id is required' });

  const { supabase } = req.app.locals;
  const { data, error } = await supabase
    .from('cron_executions')
    .select('*')
    .eq('schedule_id', schedule_id)
    .order('executed_at', { ascending: false })
    .limit(Math.min(parseInt(limit) || 20, 100));

  if (error) return res.status(500).json({ error: error.message });

  const successCount = (data || []).filter(e => e.success).length;

  res.json({
    success: true,
    schedule_id,
    total_executions: data?.length || 0,
    success_rate: data?.length ? Math.round((successCount / data.length) * 100) : null,
    executions: (data || []).map(e => ({
      executed_at: e.executed_at,
      status_code: e.status_code,
      success: e.success,
      duration_ms: e.duration_ms,
      response_preview: e.response_preview
    }))
  });
});

module.exports = router;
