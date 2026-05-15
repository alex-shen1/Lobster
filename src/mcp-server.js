// Lobster MCP server.
//
// Two transports, selected by MCP_TRANSPORT env var:
//   stdio (default for local dev / Claude Desktop)
//   http  (production: speaks streamable-HTTP behind a tunnel; bearer-auth)
//
// HTTP env:
//   MCP_PORT           default 3000
//   MCP_AUTH_TOKEN     required; client must send `Authorization: Bearer <token>`
import 'dotenv/config';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { TOOLS } from './tools/index.js';

const NAME = 'lobster';
const VERSION = '0.2.0';

function buildServer() {
  const server = new McpServer({ name: NAME, version: VERSION });
  for (const t of TOOLS) {
    server.tool(t.name, t.description, t.inputShape, t.handler);
  }
  return server;
}

async function runStdio() {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`${NAME} v${VERSION} running on stdio`);
}

async function runHttp() {
  const port = parseInt(process.env.MCP_PORT ?? '3000', 10);
  const token = process.env.MCP_AUTH_TOKEN;
  if (!token) throw new Error('MCP_AUTH_TOKEN required for HTTP transport');

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Unauthenticated health endpoint (useful for tunnel verification).
  app.get('/health', (_req, res) => res.json({ ok: true, name: NAME, version: VERSION }));

  // All MCP traffic gates on the bearer token.
  app.use('/mcp', (req, res, next) => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      return res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'unauthorized' },
        id: null,
      });
    }
    next();
  });

  // Stateless: spin up a fresh server + transport per request.
  // Simple and adequate for one user; revisit if multiple sessions ever need to share state.
  app.post('/mcp', async (req, res) => {
    try {
      const server = buildServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP request handler failed:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'internal error' },
          id: null,
        });
      }
    }
  });

  // GET /mcp and DELETE /mcp aren't used in stateless mode.
  app.get('/mcp', (_req, res) =>
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'method not allowed' }, id: null })
  );

  const httpServer = app.listen(port, () => {
    console.log(`${NAME} v${VERSION} listening on :${port} (HTTP transport)`);
  });

  function shutdown(sig) {
    console.log(`Received ${sig}, shutting down…`);
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const transport = (process.env.MCP_TRANSPORT ?? 'stdio').toLowerCase();
if (transport === 'http') {
  await runHttp();
} else if (transport === 'stdio') {
  await runStdio();
} else {
  console.error(`Unknown MCP_TRANSPORT: ${transport}. Use 'stdio' or 'http'.`);
  process.exit(2);
}

process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));
