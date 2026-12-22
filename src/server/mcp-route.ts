// MCP over HTTP: POST /mcp with "Authorization: Bearer <API key>". Answers are plain JSON (Streamable HTTP without streams).
import { Router, type Request } from 'express';
import { handle, VERSIONS } from '../mcp/protocol.js';
import { httpCall } from '../mcp/tools.js';

/** This app, reached from inside: the tools use the same API, the same checks and the same limit as anybody else. */
export const self = { url: '' };

export function mcpRoute() {
  const r = Router();
  r.all('/mcp', (req, res, next) => {
    // a web page in a browser must not talk to it (DNS rebinding); agents send no Origin
    const origin = req.get('origin');
    if (origin && hostOf(origin) !== req.get('host')) return res.status(403).json({ error: 'not allowed from a web page' });
    if (!req.apiKey) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Send your API key: Authorization: Bearer <key>. Make one in Profile > API keys.' });
    if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').json({ error: 'Use POST' });
    // initialize agrees on a version itself (the client may send its newest in the header); after that the header must be one we know
    const v = req.get('mcp-protocol-version');
    if (v && req.body?.method !== 'initialize' && !VERSIONS.includes(v)) return res.status(400).json({ error: `Unsupported MCP protocol version ${v}` });
    if (Array.isArray(req.body)) return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one message per request' } });
    void handle(req.body, httpCall(self.url, key(req))).then(out => (out ? res.json(out) : res.status(202).end())).catch(next);
  });
  return r;
}
const hostOf = (origin: string) => { try { return new URL(origin).host; } catch { return null; } }; // "null" and other junk: not this host
const key = (req: Request) => /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '')![1];
