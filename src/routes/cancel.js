const express = require('express');
const router = express.Router();

router.post('/', async (req, res) => {
  const { schedule_id, agent_id } = req.body;
  if (!schedule_id) return res.status(400).json({ error: 'schedule_id is required' });

  const { supabase } = req.app.locals;

  // Verify ownership
  const { data: schedule } = await supabase.from('cron_schedules').select('agent_id, active').eq('id', schedule_id).single();
  if (!schedule) return res.status(404).json({ error: 'Schedule not found' });
  if (agent_id && schedule.agent_id !== agent_id) return res.status(403).json({ error: 'Not authorized to cancel this schedule' });

  await supabase.from('cron_schedules').update({ active: false }).eq('id', schedule_id);

  res.json({ success: true, schedule_id, message: 'Schedule cancelled successfully.' });
});

// GET variant for Bazaar
router.get('/', (req, res) => {
  res.status(400).json({ error: 'Use POST to cancel a schedule. Required: schedule_id in request body.' });
});

module.exports = router;
