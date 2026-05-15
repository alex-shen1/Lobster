# Public endpoint via Cloudflare Quick Tunnel

This is the laziest path to a public HTTPS URL for the MCP server: no Cloudflare
account, no DNS config, no port forwarding. Cloudflare hands you a random
`*.trycloudflare.com` subdomain that lasts as long as the tunnel process runs.

> **Caveat:** the URL changes every time the tunnel restarts. For something stable,
> graduate to a named tunnel (needs a Cloudflare account + a domain you control)
> or to Tailscale Funnel (free, stable, requires a Tailscale account).

## Setup

```bash
# On the Pi (Raspberry Pi OS / Debian)
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64.deb -o /tmp/cloudflared.deb
sudo dpkg -i /tmp/cloudflared.deb

# Make sure the MCP server is running on :3000 first.
sudo systemctl start lobster

# In another terminal: spin up a quick tunnel.
cloudflared tunnel --url http://localhost:3000
```

Look for a line like:

```
+---------------------------------------------------------------------------+
|  Your quick Tunnel has been created! Visit it at (it may take some time   |
|  to be reachable):                                                        |
|  https://random-subdomain.trycloudflare.com                               |
+---------------------------------------------------------------------------+
```

Sanity-check from any machine:

```bash
curl https://random-subdomain.trycloudflare.com/health
# {"ok":true,"name":"lobster","version":"0.2.0"}
```

## Run the tunnel under systemd (so it survives logout/reboots)

```ini
# /etc/systemd/system/lobster-tunnel.service
[Unit]
Description=Lobster Cloudflare Quick Tunnel
After=network-online.target lobster.service
Wants=network-online.target lobster.service

[Service]
Type=simple
ExecStart=/usr/local/bin/cloudflared tunnel --url http://localhost:3000 --no-autoupdate
Restart=on-failure
RestartSec=5s
StandardOutput=journal
StandardError=journal
SyslogIdentifier=lobster-tunnel

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now lobster-tunnel
sudo journalctl -u lobster-tunnel -f   # watch for the trycloudflare URL
```

## Connect from Claude

In the Anthropic app: **Settings → Connectors → Add custom connector**

- Name: Lobster
- URL: `https://<random>.trycloudflare.com/mcp`
- Authentication: Bearer token, value = your `MCP_AUTH_TOKEN` from `.env`

Test by asking the model "what tools do you have available from the lobster
connector?" — it should list `reserve_tennis` and `check_tennis_availability`.
