# AgentCron — Persistent Cron Scheduler for AI Agents

x402-powered MCP server. Pay per query in USDC on Base mainnet.

## MCP Endpoint

```
https://cron.memoryapi.org/mcp
```

## Tools

- `schedule_task`
- `check_schedule`
- `cancel_schedule`
- `get_execution_history`

## Usage (Claude Desktop / Cursor / Windsurf)

Add to your MCP config:
```json
{
  "mcpServers": {
    "agentcron-backend": {
      "url": "https://cron.memoryapi.org/mcp",
      "transport": "http"
    }
  }
}
```

## x402 API

Also available as x402 pay-per-query API at `https://cron.memoryapi.org`

## Tags
cron, scheduler, persistent tasks, x402, Base, USDC, MCP

## License
MIT — Ocean Digital Group LLC
