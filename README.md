# Lobster

A personal MCP server that exposes home-automation chores to Claude. Currently:

- **`reserve_tennis(date, time)`** — book the AVA Ballston tennis court
- **`check_tennis_availability(date)`** — see which 90-minute blocks are free / taken

Designed to run on a Raspberry Pi at home, exposed via a tunnel, and used from
the Anthropic apps (desktop / web / mobile) as a custom connector.

```
Anthropic app  ──https+bearer──▶  Cloudflare Tunnel  ──▶  Pi:3000  ──▶  Playwright  ──▶  avalonaccess.com
                                                            │
                                                            └── MCP server (this repo)
```

## Setup

```bash
npm install
npx playwright install chromium
cp .env.example .env
```

Fill `.env`:

| Var | Purpose |
| --- | --- |
| `AVALON_USERNAME` | avalonaccess.com email |
| `AVALON_PASSWORD` | avalonaccess.com password (quote it if it contains `#`) |
| `MCP_TRANSPORT`   | `stdio` for local dev / Claude Desktop, `http` for production |
| `MCP_PORT`        | HTTP transport only — port to listen on (default 3000) |
| `MCP_AUTH_TOKEN`  | HTTP transport only — required bearer token. Generate with `openssl rand -hex 32` |

## Run locally with Claude Desktop (stdio)

Faster iteration — no tunnel needed.

In Claude Desktop's MCP config (Settings → Developer → Edit Config), add:

```json
{
  "mcpServers": {
    "lobster": {
      "command": "node",
      "args": ["/absolute/path/to/Lobster/src/mcp-server.js"],
      "env": { "MCP_TRANSPORT": "stdio" }
    }
  }
}
```

Restart Claude Desktop. Ask: *"what tools does lobster have?"*

## Deploy to the Pi (HTTP behind a tunnel)

```bash
# On the Pi (as your normal user, not root)
git clone <this repo> ~/lobster && cd ~/lobster
npm ci
npx playwright install --with-deps chromium
scp your-laptop:/path/to/.env ./.env

# Generate an auth token if you haven't:
openssl rand -hex 32  # paste into .env as MCP_AUTH_TOKEN

# Install + start the systemd service (sets MCP_TRANSPORT=http)
sudo bash deploy/install-systemd.sh

sudo systemctl status lobster
sudo journalctl -u lobster -f
```

Then expose it publicly — see [`deploy/TUNNEL.md`](deploy/TUNNEL.md) for the
Cloudflare Quick Tunnel setup. Once that's running, add the URL +
`MCP_AUTH_TOKEN` to the Anthropic app's custom connectors UI.

## Direct CLI (no MCP, no Claude — straight Playwright)

Useful for testing the underlying tool implementations.

```bash
# Dry run — fills the form and screenshots, but does not click Reserve.
node src/cli/reserve.js --date 2026-05-16 --time 18:00 --dry-run

# Real reservation
node src/cli/reserve.js --date 2026-05-16 --time 18:00
```

## Layout

```
src/
  mcp-server.js              MCP entrypoint; supports stdio + streamable HTTP
  tools/
    index.js                 Tool registry (definitions + MCP-shaped handlers)
    reserveTennis.js         Booking flow
    checkTennisAvailability.js  Read-only availability check
    login.js                 Shared Avalon Access login
    _tennis-shared.js        Constants + page helpers shared between tennis tools
    _explore.js              One-off site discovery script (kept for re-discovery)
    _probe-*.js              Diagnostic scripts (kept for reference)
  cli/
    reserve.js               CLI wrapper around reserveTennis
deploy/
  lobster.service            systemd unit for the MCP server
  install-systemd.sh         Templater + installer for the unit
  TUNNEL.md                  How to expose it publicly via Cloudflare Quick Tunnel
```

## Adding a new tool

1. Implement `src/tools/myTool.js` exporting an async function returning whatever shape you like internally.
2. Add an entry to `TOOLS` in `src/tools/index.js`:
   - `name` (snake_case)
   - `description` (model-facing — includes when to use it and any safety guidance)
   - `inputShape` (Zod object shape for arguments)
   - `handler` returning `{ content: [...], isError? }` — text and image blocks supported

That's it. The MCP server picks it up automatically on next start.

## Notes

- **Confirmation:** the Anthropic apps prompt you to approve each tool call before it runs. So a hallucinated booking can't slip through — you'll see the exact arguments and have to tap Allow.
- Tennis blocks are 90 minutes, starting at 7:00, 8:30, 10:00, 11:30 AM, 1:00, 2:30, 4:00, 5:30, 7:00 PM. The tool snaps requested times to the nearest available block, skipping ones taken by other residents.
- Avalon Access has no 2FA / captcha as of the build date, so headless login works.
- Each tool call opens a fresh browser and logs in (~5 seconds). No session reuse — simpler, slightly slower.
