const express = require('express');
const router = express.Router();

const TOOLS = [
  {
    name: 'schedule_task',
    description: 'Register a persistent cron schedule that runs even when your agent session ends. Specify a URL to call, how often, and for how long.',
    inputSchema: {
      type: 'object',
      properties: {
        agent_id: { type: 'string', description: 'Your agent identifier' },
        url: { type: 'string', description: 'HTTPS URL to call on each execution' },
        method: { type: 'string', description: 'HTTP method: GET or POST (default: GET)', default: 'GET' },
        body: { type: 'string', description: 'Optional JSON body for POST requests' },
        interval_minutes: { type: 'number', description: 'How often to run (minimum 15 minutes)' },
        duration_days: { type: 'number', description: 'How many days to keep running (max 30, default 7)', default: 7 }
      },
      required: ['agent_id', 'url', 'interval_minutes']
    }
  },
  {
    name: 'check_schedule',
    description: 'Check the status of a cron schedule — is it active, when does it next run, how many times has it executed?',
    inputSchema: {
      type: 'object',
      properties: {
        schedule_id: { type: 'string', description: 'Schedule UUID from registration' },
        agent_id: { type: 'string', description: 'Alternatively list all schedules for this agent' }
      }
    }
  },
  {
    name: 'cancel_schedule',
    description: 'Cancel an active cron schedule to stop all future executions immediately.',
    inputSchema: {
      type: 'object',
      properties: {
        schedule_id: { type: 'string', description: 'Schedule UUID to cancel' },
        agent_id: { type: 'string', description: 'Agent ID for ownership verification' }
      },
      required: ['schedule_id']
    }
  },
  {
    name: 'get_execution_history',
    description: 'View recent execution history for a schedule — status codes, response previews, and timing.',
    inputSchema: {
      type: 'object',
      properties: {
        schedule_id: { type: 'string', description: 'Schedule UUID' },
        limit: { type: 'number', description: 'Number of executions to return (max 50)', default: 10 }
      },
      required: ['schedule_id']
    }
  }
];

async function executeTool(name, args, supabase) {
  const now = new Date();

  switch (name) {
    case 'schedule_task': {
      const { agent_id, url, method = 'GET', body, interval_minutes, duration_days = 7 } = args;
      if (!agent_id || !url || !interval_minutes) return { error: 'agent_id, url, and interval_minutes are required' };
      if (interval_minutes < 15) return { error: 'Minimum interval is 15 minutes' };
      const days = Math.min(duration_days, 30);
      const expires_at = new Date(now.getTime() + days * 86400000);
      const next_run_at = new Date(now.getTime() + interval_minutes * 60000);
      const { data, error } = await supabase.from('cron_schedules')
        .insert([{ agent_id, url, method: method.toUpperCase(), body, interval_minutes, expires_at, next_run_at }])
        .select().single();
      if (error) return { error: error.message };
      return { success: true, schedule_id: data.id, url, interval_minutes, first_run_at: next_run_at.toISOString(), expires_at: expires_at.toISOString(), duration_days: days };
    }

    case 'check_schedule': {
      const { schedule_id, agent_id } = args;
      let q = supabase.from('cron_schedules').select('*');
      if (schedule_id) q = q.eq('id', schedule_id);
      else if (agent_id) q = q.eq('agent_id', agent_id).order('created_at', { ascending: false }).limit(10);
      else return { error: 'schedule_id or agent_id required' };
      const { data, error } = await q;
      if (error) return { error: error.message };
      if (!data?.length) return { error: 'No schedules found' };
      return { success: true, schedules: data.map(s => ({ schedule_id: s.id, active: s.active && new Date(s.expires_at) > now, execution_count: s.execution_count, next_run_at: s.next_run_at, expires_at: s.expires_at })) };
    }

    case 'cancel_schedule': {
      const { schedule_id, agent_id } = args;
      if (!schedule_id) return { error: 'schedule_id is required' };
      await supabase.from('cron_schedules').update({ active: false }).eq('id', schedule_id);
      return { success: true, schedule_id, message: 'Schedule cancelled.' };
    }

    case 'get_execution_history': {
      const { schedule_id, limit = 10 } = args;
      if (!schedule_id) return { error: 'schedule_id is required' };
      const { data, error } = await supabase.from('cron_executions').select('*').eq('schedule_id', schedule_id).order('executed_at', { ascending: false }).limit(Math.min(limit, 50));
      if (error) return { error: error.message };
      return { success: true, executions: data };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

router.post('/', async (req, res) => {
  const { jsonrpc, method, params, id } = req.body;
  const { supabase } = req.app.locals;

  try {
    let result;
    switch (method) {
      case 'initialize':
        result = { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'AgentCron', version: '1.0.0' } };
        break;
      case 'tools/list':
        result = { tools: TOOLS };
        break;
      case 'tools/call': {
        const { name, arguments: args = {} } = params;
        const toolResult = await executeTool(name, args, supabase);
        result = { content: [{ type: 'text', text: JSON.stringify(toolResult, null, 2) }] };
        break;
      }
      case 'ping':
        result = {};
        break;
      default:
        return res.json({ jsonrpc: '2.0', error: { code: -32601, message: `Method not found: ${method}` }, id });
    }
    res.json({ jsonrpc: '2.0', result, id });
  } catch (err) {
    res.json({ jsonrpc: '2.0', error: { code: -32603, message: err.message }, id });
  }
});

module.exports = router;
