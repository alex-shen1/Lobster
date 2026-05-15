// Spawn the MCP server over stdio and exercise it as a client.
// Verifies: server starts, initialize handshake works, tools are listed.
// Doesn't actually call the tools (that would log into Avalon).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['src/mcp-server.js'],
  env: { ...process.env, MCP_TRANSPORT: 'stdio' },
});

const client = new Client(
  { name: 'lobster-smoke-test', version: '0.0.1' },
  { capabilities: {} }
);

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  console.log(`Server returned ${tools.length} tools:`);
  for (const t of tools) {
    console.log(`  - ${t.name}: ${t.description.split('\n')[0].slice(0, 80)}`);
    console.log(`      args: ${Object.keys(t.inputSchema?.properties ?? {}).join(', ')}`);
  }

  // Read-only sanity call: check tomorrow's availability.
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  console.log(`\nCalling check_tennis_availability { date: ${tomorrow} } …`);
  const result = await client.callTool({
    name: 'check_tennis_availability',
    arguments: { date: tomorrow },
  });
  console.log('isError:', result.isError ?? false);
  for (const c of result.content) {
    if (c.type === 'text') console.log(c.text);
    else console.log(`(${c.type} block, ${c.data?.length ?? 0} chars)`);
  }
} finally {
  await client.close().catch(() => {});
}
