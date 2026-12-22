// A small MCP server (Model Context Protocol, JSON-RPC 2.0): initialize, ping, tools/list, tools/call.
// Used over stdio (src/mcp/stdio.ts) and over HTTP (POST /mcp, src/server/mcp-route.ts).
import { TOOLS, runTool, type Call } from './tools.js';

export const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };
type Reply = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

const ok = (id: Msg['id'], result: unknown): Reply => ({ jsonrpc: '2.0', id: id ?? null, result });
const fail = (id: Msg['id'], code: number, message: string): Reply => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** One message in, one reply out (null for a notification or a reply from the client). */
export async function handle(msg: unknown, call: Call): Promise<Reply | null> {
  const m = (msg && typeof msg === 'object' ? msg : {}) as Msg;
  if (m.jsonrpc !== '2.0' || (typeof m.method !== 'string' && !('result' in m) && !('error' in m))) return fail(m.id, -32600, 'Invalid request');
  if (m.id === undefined || typeof m.method !== 'string') return null; // notifications (initialized, cancelled) and replies need no answer
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion ?? '');
      return ok(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'wednesday', title: 'Wednesday', version: '1.0.0' },
        instructions: 'Wednesday is a work management app. Start with list_boards or search_items, read a board with get_board, then change items with the other tools. Refer to columns and statuses by the names get_board shows.',
      });
    }
    case 'ping': return ok(m.id, {});
    case 'tools/list': return ok(m.id, { tools: TOOLS.map(({ run: _run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === m.params?.name);
      if (!tool) return fail(m.id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      return ok(m.id, await runTool(tool, m.params?.arguments ?? {}, call));
    }
    default: return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}
