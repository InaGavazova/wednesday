// Files in memory: uploads, logos and the page template live here and are gone when the page reloads.
import { Buffer } from './buffer.js';
import { resolve, dirname } from './path.js';

const files = new Map<string, Uint8Array>(), dirs = new Set<string>(['/']);
const missing = (p: string) => Object.assign(new Error(`ENOENT: no such file or directory, '${p}'`), { code: 'ENOENT' });
function mkdirSync(p: string, _o?: unknown) { for (let d = resolve(p); d !== '/'; d = dirname(d)) dirs.add(d); }
function writeFileSync(p: string, data: string | Uint8Array) {
  const f = resolve(p); mkdirSync(dirname(f));
  files.set(f, typeof data === 'string' ? Buffer.from(data) : Buffer.from(data));
}
function readFileSync(p: string, encoding?: string | { encoding?: string }) {
  const f = files.get(resolve(p)); if (!f) throw missing(p);
  const e = typeof encoding === 'string' ? encoding : encoding?.encoding;
  return e ? Buffer.from(f).toString(e) : Buffer.from(f);
}
const existsSync = (p: string) => files.has(resolve(p)) || dirs.has(resolve(p));
function readdirSync(p: string) {
  const d = resolve(p); if (!dirs.has(d)) throw missing(p);
  const pre = d === '/' ? '/' : d + '/', out = new Set<string>();
  for (const k of [...files.keys(), ...dirs]) if (k.startsWith(pre) && k !== d) out.add(k.slice(pre.length).split('/')[0]);
  return [...out];
}
function rmSync(p: string, o?: { force?: boolean }) { const f = resolve(p); if (!files.delete(f) && !dirs.delete(f) && !o?.force) throw missing(p); }
function realpathSync(p: string) { if (!existsSync(p)) throw missing(p); return resolve(p); }
function statSync(p: string) { const f = files.get(resolve(p)); if (!f && !dirs.has(resolve(p))) throw missing(p); return { size: f?.length ?? 0, isFile: () => !!f, isDirectory: () => !f }; }
export { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, realpathSync, statSync };
export default { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, realpathSync, statSync };
