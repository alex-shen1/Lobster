# CLAUDE.md

Orientation for future Claude sessions on this repo. Pairs with `README.md`
(user-facing setup) — this file is the "what's going on, what's been verified,
what's left" briefing.

## What this is

A personal MCP server exposing home-automation chores to Claude. Runs on a
Raspberry Pi, exposed via a tunnel, consumed by the Anthropic apps (desktop /
web / mobile) as a custom connector.

Currently one domain — the AVA Ballston tennis court at avalonaccess.com.
Designed to be additive: drop a file in `src/tools/`, add a registry entry,
done.

## Story so far (read this first)

The architecture has been refactored twice. If something in the codebase looks
vestigial, it probably is.

1. **v0 (Discord bot, removed):** Listened for DMs, parsed natural language
   with Claude Haiku into `{action, args}`, dispatched to handlers. Had a
   yes/no confirmation gate. Deleted entirely in the v0.2 pivot.
2. **v0.2 (MCP server, current):** Discord layer is gone. The model is now
   whatever Claude client the user is talking to. The server speaks MCP and
   exposes tools that Claude calls directly. Per-call approval is handled by
   the Anthropic app's connector UI (no in-server confirmation needed).

The pivot rationale: Discord was incidental scaffolding. The user already
chats with Claude — there was no reason to insert Discord + a parser + an API
key in front of it. MCP collapses three layers (Discord adapter, intent
parser, action dispatcher) into one (tool registry + handlers).

## Architecture

```
Anthropic app (desktop/mobile)
        │  HTTPS + Bearer <MCP_AUTH_TOKEN>
        ▼
[ Cloudflare Quick Tunnel ]
        │  localhost:3000
        ▼
   MCP server (src/mcp-server.js)
        │  in-process tool dispatch
        ▼
   src/tools/*.js   ────▶   Playwright   ────▶   avalonaccess.com
```

Two transports:
- `stdio` — for local dev with Claude Desktop. Fast iteration loop.
- `http` — production behind a tunnel. Bearer-auth gated.

Selected by `MCP_TRANSPORT` env var. Defaults to `stdio`.

## File map

```
src/
  mcp-server.js               Entrypoint. Selects transport, registers tools.
  tools/
    index.js                  TOOLS = [{name, description, inputShape, handler}]
                              Handlers wrap underlying functions, shape responses
                              into MCP {content: [...], isError?}.
    _tennis-shared.js         Constants + helpers shared between tennis tools:
                              VALID_BLOCKS, to12h/to24h/add90Min, pickBlock,
                              readTakenSlots, openReservationPage.
    reserveTennis.js          Main booking flow.
    checkTennisAvailability.js Read-only slot status.
    login.js                  Shared Avalon login helper.
    _explore.js               One-off site re-discovery script. Keep for when
                              Avalon redesigns and selectors break.
    _probe-reservations.js    Diagnostic: separately dumps #resv-settings vs
                              #upcoming-resv. How we figured out the upcoming-
                              resv-isn't-yours bug.
    _probe-endpoint.js        Diagnostic: hits GetUpcomingReservationsByAmenity
                              with different dates to characterize the endpoint.
  cli/
    reserve.js                CLI wrapper around reserveTennis (no MCP).
                              Useful for: dry-runs, debugging without Claude.
    smoke-test.js             Spawns mcp-server.js, lists tools, calls
                              check_tennis_availability for tomorrow. Confirms
                              the MCP plumbing works end-to-end.
deploy/
  lobster.service             systemd unit for the MCP server (HTTP mode).
  install-systemd.sh          Templates + installs the unit on the Pi.
  TUNNEL.md                   Cloudflare Quick Tunnel setup walkthrough.
```

## Site-specific knowledge (avalonaccess.com)

**Login form:** `#UserName`, `#password` (lowercase), submit via `#submit-sign-in`.
Pressing Enter does NOT submit reliably — click the button. After submit, the
URL leaves `/UserProfile/LogOn` on success; check this rather than waiting for
"networkidle".

**Tennis amenity key:** `74b19b95-d1d6-4013-9914-c341c1b9b082`. Reservation URL
is `/Information/Information/AmenityReservation?amenityKey=<key>`. Direct
navigation is more reliable than clicking through the amenities catalog.

**The 9 valid 90-minute blocks** (codified in `_tennis-shared.js`):
7:00, 8:30, 10:00, 11:30 AM, 1:00, 2:30, 4:00, 5:30, 7:00 PM. The
`#SelStartTime` dropdown shows 30-min granularity but the server only accepts
these specific starts. `pickBlock(time, taken)` snaps a requested time to the
nearest available block and skips taken ones.

**THE BIG GOTCHA — `#upcoming-resv`:** The right-column panel labeled
"Upcoming Reservations" *does not* show YOUR reservations. It shows ALL
reservations on the tennis amenity for the currently-selected date. The
endpoint is `GetUpcomingReservationsByAmenity?amenity=...&date=...` — scoped
by amenity+date, not by user. v0.1 misinterpreted this as "you already have a
reservation" and aborted incorrectly. v0.2 reads it as "taken slots on this
date" and uses it to skip occupied blocks in `pickBlock`. The "you're already
booked" check has been removed entirely; if the server enforces a per-user
limit, the post-submit error parser will surface it.

**Date format:** The form uses M/D/YYYY without zero-padding (e.g. `5/9/2026`).
The `#resv-date` input is a readonly jQuery UI datepicker. Set it via
`$('#resv-date').datepicker('setDate', d).trigger('change')` rather than
typing — the change handler refreshes the slot data.

**OneTrust cookie banner:** Covers the form in screenshots. Dismiss with
`page.click('#onetrust-accept-btn-handler')`. Wrapped in try/catch since
it may not always appear.

**`.env` quirk:** The Avalon password contains `#`. dotenv treats `#` as a
comment delimiter unless the value is quoted. Always wrap passwords in
double-quotes in `.env` when they could contain `#` or whitespace.

## Verified vs. unverified

### Verified (worked in this session)

- Login flow against the real account
- Navigation to the reservation page
- Reading `#upcoming-resv` and parsing taken slots
- Setting date via the jQuery datepicker
- Filling start/end time, party-of-2, T&C checkbox
- Dry-run submit (form fully filled, just doesn't click Reserve)
- MCP server boots on stdio
- MCP client (`smoke-test.js`) can list tools and call `check_tennis_availability`
  end-to-end
- The whole pipeline correctly skips blocks taken by other residents

### Not yet verified

- **Real submit through MCP.** The user has been actually booking via the
  CLI / manually during the session. A full real reservation through the MCP
  layer hasn't been done. The submit path itself was tested in v0.1 (it works);
  the MCP wrapping is mechanical.
- **HTTP transport.** Code is written but never started. No curl against
  `/health`, no MCP-over-HTTP client call.
- **Bearer auth.** Same — written, not exercised.
- **Cloudflare Quick Tunnel.** Not installed, not tunneled.
- **Pi deployment.** All work has been on the user's Windows laptop.
- **Anthropic app connector.** Not added — depends on the tunnel.

## What's queued

In rough priority order:

1. Smoke-test HTTP transport: `MCP_TRANSPORT=http MCP_AUTH_TOKEN=test123 npm start`, then `curl localhost:3000/health` and an MCP-over-HTTP client call. Verify bearer auth rejects unauthorized requests.
2. Move the repo to the Pi. `git clone`, `npm ci`, `npx playwright install --with-deps chromium`, scp `.env` over.
3. Install systemd unit: `sudo bash deploy/install-systemd.sh`.
4. Install cloudflared, start a quick tunnel, capture the `*.trycloudflare.com` URL.
5. Add the URL to the Anthropic app as a custom connector with the bearer token.
6. Try a real reservation through Claude.
7. **Rotate the Avalon password.** The user pasted it earlier in this conversation transcript; treat as compromised.

## Common commands

```bash
# Local dev: list MCP tools and ping check_tennis_availability
node src/cli/smoke-test.js

# Real Playwright run without MCP (dry-run first!)
node src/cli/reserve.js --date 2026-05-16 --time 18:00 --dry-run
node src/cli/reserve.js --date 2026-05-16 --time 18:00

# Re-discover site selectors if Avalon changes their HTML
node src/tools/_explore.js   # dumps explore-output/{html,png}

# Start MCP server explicitly in HTTP mode (for tunnel testing)
MCP_TRANSPORT=http MCP_AUTH_TOKEN=dev npm start
curl -s localhost:3000/health
```

## Conventions

- ESM modules everywhere (`"type": "module"` in package.json). Use `import`.
- Tool handlers always return `{ content: [...], isError? }`. Internal helper
  functions can return whatever shape is convenient; the registry layer in
  `tools/index.js` adapts them to MCP.
- Screenshots: every Playwright run writes to `screenshots/` with an
  ISO-timestamped filename. The reserve flow writes both a pre-submit and a
  post-submit shot.
- Diagnostic scripts have `_` prefix (`_explore.js`, `_probe-*.js`,
  `_tennis-shared.js`). The shared helpers prefix is just a sort-it-to-top
  convention.
- `.env` quoting: always double-quote values that could contain `#`.

## Adding a new tool

1. Write `src/tools/myTool.js` exporting an async function that returns
   whatever's convenient internally.
2. Add to `TOOLS` in `src/tools/index.js`: `{ name, description, inputShape,
   handler }`. The handler adapts the function's return value to MCP shape.
3. Bounce the MCP server. Claude picks it up on the next `listTools` call.

Description writing tips: include WHEN to use it and any safety notes (e.g.
"confirm with the user before calling"). Claude reads these and they directly
shape behavior.

## Pivot history (in case it comes up again)

- **Discord bot** → considered but pivoted away. The Discord adapter,
  intent-parser, and yes/no confirmation gate are all in `git log` of the
  early commits if needed. They're not coming back unless the user wants
  phone access without using the Anthropic apps.
- **OpenClaw** → considered but skipped. For one user with 1-3 tools,
  OpenClaw's multi-platform adapters + skill marketplace are overhead. We
  can install OpenClaw skills later by adding ~100 LOC of skill-loading;
  no need to onboard to the whole framework now.
- **Direct port-forwarding (no tunnel)** → rejected. Requires domain + DDNS
  + TLS termination + dodging CGNAT. Cloudflare Quick Tunnel is one command.

## Don't forget

- `.env` is gitignored. Don't commit it. The password is in plaintext there
  and was also pasted in the original conversation transcript — should be
  rotated.
- `screenshots/` is gitignored. They contain rendered pages from the user's
  authenticated session, including their name and unit number.
- `explore-output/` is gitignored. Same reason.
