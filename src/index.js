require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), override: true });
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const { paymentMiddleware, x402ResourceServer } = require('@x402/express');
const { bazaarResourceServerExtension } = require('@x402/extensions');
const { ExactEvmScheme } = require('@x402/evm/exact/server');
const { HTTPFacilitatorClient } = require('@x402/core/server');
const { startWorker } = require('./worker');

const registerRouter = require('./routes/register');
const statusRouter = require('./routes/status');
const cancelRouter = require('./routes/cancel');
const historyRouter = require('./routes/history');
const mcpRouter = require('./routes/mcp');

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '50kb' }));

const PAY_TO = process.env.X402_WALLET_ADDRESS || '0x24FAcafEB49b4e3FACF0B3e69604A2F4640c9bf2';
const X402_NETWORK = 'eip155:8453';
const PORT = process.env.PORT || 3004;

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
app.locals.supabase = supabase;

app.get('/', (req, res) => res.json({
  status: 'ok', service: 'AgentCron', version: '1.0.0',
  description: 'Persistent cron scheduler for AI agents — x402 on Base mainnet',
  endpoints: {
    register: 'POST /x402/cron/register — Register a persistent schedule ($0.05)',
    status:   'GET  /x402/cron/status   — Check schedule status ($0.001)',
    cancel:   'POST /x402/cron/cancel   — Cancel a schedule ($0.005)',
    history:  'GET  /x402/cron/history  — View execution history ($0.001)'
  }
}));

app.get('/openapi.json', (req, res) => res.sendFile(require('path').join(__dirname, 'openapi.json')));
app.get('/favicon.ico', (req, res) => res.redirect('https://memoryapi.org/favicon.ico'));

try {
  const { createFacilitatorConfig } = require('@coinbase/x402');
  const rawConfig = createFacilitatorConfig(process.env.CDP_API_KEY_NAME, process.env.CDP_API_KEY_PRIVATE_KEY);
  const facilitatorClient = new HTTPFacilitatorClient({ url: rawConfig.url, createAuthHeaders: rawConfig.createAuthHeaders });
  const x402Server = new x402ResourceServer(facilitatorClient)
    .register(X402_NETWORK, new ExactEvmScheme())
    .registerExtension(bazaarResourceServerExtension);

  app.use(paymentMiddleware(
    {
      'GET /x402/cron/register': {
        accepts: [{ scheme: 'exact', price: '$0.05', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'Register a persistent cron schedule that survives session termination.',
        extensions: { bazaar: { info: {
          description: 'Register a persistent cron schedule. Specify URL, interval, and duration.',
          input: { type: 'http', method: 'GET',
            queryParams: { agent_id: 'my-agent', url: 'https://myapp.com/webhook', interval_minutes: '60', duration_days: '7' },
            schema: { properties: {
              agent_id: { type: 'string' }, url: { type: 'string' },
              interval_minutes: { type: 'string' }, duration_days: { type: 'string' }
            }, required: ['agent_id', 'url', 'interval_minutes'] }
          },
          output: { example: { success: true, schedule_id: 'uuid', interval_minutes: 60, expires_at: '2026-01-08T00:00:00Z', executions_expected: 168 } }
        }}}
      },
      'POST /x402/cron/register': {
        accepts: [{ scheme: 'exact', price: '$0.05', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'Register a persistent cron schedule that survives session termination. Agent specifies URL, HTTP method, interval, and duration. Runs even when the agent is offline.',
        extensions: { bazaar: { info: {
          description: 'Register a persistent cron schedule. AgentCron calls your URL on the specified interval for up to 30 days — continues running even after the agent session ends.',
          input: { type: 'http', method: 'POST', bodyType: 'json',
            body: { agent_id: 'my-agent', url: 'https://myapp.com/webhook', method: 'POST', interval_minutes: 60, duration_days: 7 },
            schema: { properties: {
              agent_id: { type: 'string', description: 'Your agent identifier' },
              url: { type: 'string', description: 'HTTPS URL to call on each execution' },
              method: { type: 'string', description: 'HTTP method: GET, POST, PUT (default: GET)' },
              headers: { type: 'object', description: 'Optional HTTP headers to include' },
              body: { type: 'string', description: 'Optional request body for POST/PUT' },
              interval_minutes: { type: 'integer', description: 'How often to call the URL (min: 15 minutes)' },
              duration_days: { type: 'integer', description: 'How many days to keep running (max: 30, default: 7)' }
            }, required: ['agent_id', 'url', 'interval_minutes'] }
          },
          output: { example: { success: true, schedule_id: 'uuid', interval_minutes: 60, first_run_at: '2026-01-01T01:00:00Z', expires_at: '2026-01-08T00:00:00Z', duration_days: 7, executions_expected: 168, message: 'Schedule registered. Will call your URL every 60 minutes for 7 days.' } }
        }}}
      },
      'GET /x402/cron/status': {
        accepts: [{ scheme: 'exact', price: '$0.001', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'Check the status of a cron schedule including next run time, execution count, and expiry.',
        extensions: { bazaar: { info: {
          description: 'Check cron schedule status. Returns active state, next run time, execution count, and expiry date.',
          input: { type: 'http', method: 'GET',
            queryParams: { schedule_id: 'uuid-of-your-schedule' },
            schema: { properties: {
              schedule_id: { type: 'string', description: 'Schedule UUID from registration' },
              agent_id: { type: 'string', description: 'Alternatively, get all schedules for an agent' }
            }, required: [] }
          },
          output: { example: { success: true, schedules: { schedule_id: 'uuid', active: true, execution_count: 42, next_run_at: '2026-01-01T02:00:00Z', expires_in_days: 5 } } }
        }}}
      },
      'POST /x402/cron/cancel': {
        accepts: [{ scheme: 'exact', price: '$0.005', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'Cancel an active cron schedule to stop future executions.',
        extensions: { bazaar: { info: {
          description: 'Cancel an active cron schedule immediately. No further executions will occur.',
          input: { type: 'http', method: 'POST', bodyType: 'json',
            body: { schedule_id: 'uuid-of-your-schedule', agent_id: 'my-agent' },
            schema: { properties: {
              schedule_id: { type: 'string', description: 'Schedule UUID to cancel' },
              agent_id: { type: 'string', description: 'Your agent ID for ownership verification' }
            }, required: ['schedule_id'] }
          },
          output: { example: { success: true, schedule_id: 'uuid', message: 'Schedule cancelled successfully.' } }
        }}}
      },
      'GET /x402/cron/history': {
        accepts: [{ scheme: 'exact', price: '$0.001', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'View execution history for a cron schedule including status codes, response previews, and timing.',
        extensions: { bazaar: { info: {
          description: 'View execution history for a schedule. Returns status codes, response previews, and timing for recent runs.',
          input: { type: 'http', method: 'GET',
            queryParams: { schedule_id: 'uuid-of-your-schedule', limit: '20' },
            schema: { properties: {
              schedule_id: { type: 'string', description: 'Schedule UUID' },
              limit: { type: 'string', description: 'Number of executions to return (max 100)' }
            }, required: ['schedule_id'] }
          },
          output: { example: { success: true, total_executions: 42, success_rate: 98, executions: [{ executed_at: '2026-01-01T01:00:00Z', status_code: 200, success: true, duration_ms: 234 }] } }
        }}}
      }
    },
    x402Server,
    { afterSettle: (req, res, next, s) => { const e = s?.extensionResponses; if (e) console.log('[CDP] EXTENSION-RESPONSES:', JSON.stringify(e)); next(); } },
    null, true
  ));

  console.log('CDP auth configured for x402 mainnet');
  console.log('x402 middleware initialized:', X402_NETWORK);
} catch (err) {
  console.error('x402 init failed:', err.message);
}

app.use('/x402/cron/register', registerRouter);
app.use('/x402/cron/status', statusRouter);
app.use('/x402/cron/cancel', cancelRouter);
app.use('/x402/cron/history', historyRouter);
app.use('/mcp', mcpRouter);

app.use((req, res) => res.status(404).json({ error: 'Not found', service: 'AgentCron' }));

app.listen(PORT, () => {
  console.log(`AgentCron running on port ${PORT}`);
  startWorker(supabase);
});
