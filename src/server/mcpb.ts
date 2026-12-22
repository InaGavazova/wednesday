// "Connect Claude Desktop": a Claude Desktop extension (.mcpb) made for this Wednesday.
// Opening the file in Claude Desktop shows Install; Claude Desktop runs it with its own built-in Node, so nothing else is installed.
// The address is built in. The API key is NOT in the file: Claude Desktop asks for it when it installs the extension
// (a "sensitive" field, kept in the computer's keychain), so a forgotten download or a shared file gives nobody access.
// Format: https://github.com/anthropics/mcpb (MANIFEST.md, manifest_version 0.3). A .mcpb file is a zip.
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS } from '../mcp/tools.js';

const PROGRAM = path.join(process.cwd(), 'public', 'wednesday-mcp.mjs');

/** The address Claude Desktop will use: https, or plain http only on this computer (the program refuses anything else). */
export function extensionUrl(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname.toLowerCase());
  if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local)) || u.username || u.password) return null;
  return u.origin;
}

export function manifest(url: string, version: string) {
  return {
    manifest_version: '0.3',
    name: 'wednesday',
    display_name: 'Wednesday',
    version,
    description: `Your boards, tasks and updates in Wednesday (${url}), with exactly your rights.`,
    author: { name: 'Wednesday contributors' },
    license: 'AGPL-3.0-only',
    server: {
      type: 'node',
      entry_point: 'server/index.mjs',
      mcp_config: {
        command: 'node',
        args: ['${__dirname}/server/index.mjs'],
        env: { WEDNESDAY_URL: url, WEDNESDAY_API_KEY: '${user_config.api_key}' },
      },
    },
    user_config: {
      api_key: {
        type: 'string',
        title: 'Wednesday API key',
        description: 'Paste the key Wednesday just copied for you (it starts with wed_). It is kept in your computer\'s keychain.',
        sensitive: true,
        required: true,
      },
    },
    tools: TOOLS.map(t => ({ name: t.name, description: t.description })),
    compatibility: { runtimes: { node: '>=18.0.0' } },
  };
}

/** The .mcpb file, or null when the program is missing (it is made by npm run build). */
export function extensionFile(url: string, version: string): Buffer | null {
  if (!fs.existsSync(PROGRAM)) return null;
  return zip([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest(url, version), null, 2)) },
    { name: 'server/index.mjs', data: fs.readFileSync(PROGRAM) },
  ]);
}

// ---------------------------------------------------------------- a small zip writer (stored, no compression)
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Uint8Array) { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

export function zip(files: { name: string; data: Buffer }[]): Buffer {
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  // 1 Jan 2025, 00:00 in DOS time: the same bytes for the same content
  const time = 0, date = ((2025 - 1980) << 9) | (1 << 5) | 1;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), crc = crc32(f.data), size = f.data.length;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(size, 18); h.writeUInt32LE(size, 22);
    h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, name, f.data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031E, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(size, 20); c.writeUInt32LE(size, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE((0o100644 << 16) >>> 0, 38); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + size;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
