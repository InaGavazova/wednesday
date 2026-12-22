// POSIX paths, enough for the server: join, resolve, basename, dirname, extname.
function normalize(p: string) {
  const abs = p.startsWith('/'), out: string[] = [];
  for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
}
export const join = (...p: string[]) => normalize(p.filter(Boolean).join('/'));
export const resolve = (...p: string[]) => { let r = '/'; for (const x of p) r = x.startsWith('/') ? x : r + '/' + x; return normalize(r); };
export const basename = (p: string, ext?: string) => { const b = normalize(p).split('/').pop() ?? ''; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
export const dirname = (p: string) => { const n = normalize(p), i = n.lastIndexOf('/'); return i <= 0 ? (n.startsWith('/') ? '/' : '.') : n.slice(0, i); };
export const extname = (p: string) => { const b = basename(p), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; };
export const sep = '/';
export default { join, resolve, basename, dirname, extname, sep };
