// Wednesday for AI agents that start a program (Claude Desktop and others): MCP over stdin/stdout.
// It needs Node.js 18 or newer and two settings:
//   WEDNESDAY_URL      the address of your Wednesday, for example https://wednesday.example.com
//   WEDNESDAY_API_KEY  a key from Profile > API keys
// It is bundled into one file, which your Wednesday serves at /wednesday-mcp.mjs.
import readline from 'node:readline';
import { handle } from './protocol.js';
import { httpCall } from './tools.js';

const url = process.env.WEDNESDAY_URL, key = process.env.WEDNESDAY_API_KEY;
if (!url || !key) {
  console.error('Set WEDNESDAY_URL (your Wednesday address) and WEDNESDAY_API_KEY (from Profile > API keys).');
  process.exit(1);
}
// The key travels with every request: over plain http only to this computer, anywhere else https
let base: URL | null = null;
try { base = new URL(url); } catch { /* checked below */ }
const local = base && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname.toLowerCase());
if (!base || !(base.protocol === 'https:' || (base.protocol === 'http:' && local))) {
  console.error(base?.protocol === 'http:'
    ? `WEDNESDAY_URL uses http://, which would send your API key unencrypted. Use the https:// address of your Wednesday. Plain http:// is only for this computer (127.0.0.1 or localhost).`
    : 'WEDNESDAY_URL must be the https:// address of your Wednesday, for example https://wednesday.example.com');
  process.exit(1);
}
const call = httpCall(url, key);
const send = (m: unknown) => process.stdout.write(JSON.stringify(m) + '\n');
const lines = readline.createInterface({ input: process.stdin });
let pending = 0, closed = false;
const done = () => { if (closed && !pending) process.exit(0); };
lines.on('line', async line => {
  if (!line.trim()) return;
  let msg: unknown;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  pending++;
  try { const out = await handle(msg, call); if (out) send(out); } finally { pending--; done(); }
});
lines.on('close', () => { closed = true; done(); });
