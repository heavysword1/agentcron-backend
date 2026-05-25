const axios = require('axios');

async function runDueSchedules(supabase) {
  const now = new Date().toISOString();

  // Get all schedules due to run
  const { data: schedules, error } = await supabase
    .from('cron_schedules')
    .select('*')
    .eq('active', true)
    .lte('next_run_at', now)
    .lte('expires_at', new Date(Date.now() + 100 * 365 * 86400000).toISOString()) // not expired
    .gt('expires_at', now); // only non-expired

  if (error) { console.error('[Cron] Worker error:', error.message); return; }
  if (!schedules || schedules.length === 0) return;

  console.log(`[Cron] Running ${schedules.length} due schedule(s)`);

  for (const schedule of schedules) {
    const start = Date.now();
    let status_code = null;
    let success = false;
    let response_preview = null;

    try {
      const config = {
        method: schedule.method,
        url: schedule.url,
        headers: { 'User-Agent': 'AgentCron/1.0 (cron.memoryapi.org)', ...(schedule.headers || {}) },
        timeout: 15000
      };
      if (schedule.body && ['POST', 'PUT', 'PATCH'].includes(schedule.method)) {
        config.data = schedule.body;
      }

      const response = await axios(config);
      status_code = response.status;
      success = status_code >= 200 && status_code < 300;
      response_preview = JSON.stringify(response.data).substring(0, 200);
    } catch (err) {
      status_code = err.response?.status || 0;
      success = false;
      response_preview = err.message.substring(0, 200);
    }

    const duration_ms = Date.now() - start;
    const next_run_at = new Date(Date.now() + schedule.interval_minutes * 60000).toISOString();

    // Record execution
    await supabase.from('cron_executions').insert([{
      schedule_id: schedule.id, status_code, success, duration_ms, response_preview
    }]);

    // Update schedule
    await supabase.from('cron_schedules').update({
      next_run_at,
      last_executed_at: now,
      last_status_code: status_code,
      execution_count: (schedule.execution_count || 0) + 1
    }).eq('id', schedule.id);

    console.log(`[Cron] ${schedule.id.substring(0,8)} → ${schedule.url} → ${status_code} (${duration_ms}ms)`);
  }
}

function startWorker(supabase) {
  console.log('[Cron] Worker started — polling every 60 seconds');
  // Run immediately on start
  runDueSchedules(supabase).catch(console.error);
  // Then every 60 seconds
  setInterval(() => {
    runDueSchedules(supabase).catch(console.error);
  }, 60000);
}

module.exports = { startWorker };
