// The part of Express the server uses, so the real routes run in the browser preview unchanged:
// app/Router with use, get, post, put, patch, delete, all, :params and *, middleware, error handlers,
// json() and raw() body parsing, and the res methods the routes call. Matching is like Express 4:
// case-insensitive, a slash at the end is allowed.
import { Buffer } from './buffer.js';
import fs from './fs.js';

type Fn = ((...a: any[]) => any) & { handle?: Handler };
type Handler = (req: any, res: any, out: (err?: unknown) => void) => void;
type Layer = { method: string | null; re: RegExp; keys: string[]; prefix: boolean; fn: Fn };

function compile(path: string, prefix: boolean) {
  const keys: string[] = [];
  const body = path.replace(/\/+$/, '').split('/').map(seg => seg === '*' ? (keys.push('0'), '(.*)')
    : seg.startsWith(':') ? (keys.push(seg.slice(1)), '([^/]+?)') : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/');
  return { re: new RegExp('^' + body + (prefix ? '(?=/|$)' : '/?$'), 'i'), keys };
}
const decode = (s: string | undefined) => { try { return s === undefined ? s : decodeURIComponent(s); } catch { throw Object.assign(new URIError('bad param'), { status: 400 }); } };

function makeRouter(): Fn & Record<string, any> {
  const stack: Layer[] = [];
  const handle: Handler = (req, res, out) => {
    let i = 0;
    const next = (err?: unknown): void => {
      if (err === 'route' || err === 'router') err = undefined;
      const l = stack[i++];
      if (!l) return out(err);
      const m = l.re.exec(req.path);
      if (!m || (l.method && l.method !== req.method && !(l.method === 'GET' && req.method === 'HEAD'))) return next(err);
      let params: Record<string, string | undefined>;
      try { params = Object.fromEntries(l.keys.map((k, j) => [k, decode(m[j + 1])])); } catch (e) { return next(e); }
      if (l.prefix) {
        // a mounted router or middleware sees the path without its mount point, as in Express
        const cut = m[0], path = req.path, base = req.baseUrl;
        req.path = path.slice(cut.length) || '/'; req.baseUrl = base + cut;
        let done = false;
        const back = (e?: unknown) => { if (done) return; done = true; req.path = path; req.baseUrl = base; next(e); };
        call(l.fn, err, req, res, back);
      } else {
        req.params = params;
        call(l.fn, err, req, res, next);
      }
    };
    next();
  };
  const r: any = (req: any, res: any, next: (e?: unknown) => void) => handle(req, res, next);
  r.handle = handle;
  const add = (method: string | null, prefix: boolean) => (path: unknown, ...fns: unknown[]) => {
    if (typeof path !== 'string') { fns.unshift(path); path = '/'; }
    const { re, keys } = compile(path as string, prefix);
    for (const fn of fns.flat() as Fn[]) stack.push({ method, re, keys, prefix, fn });
    return r;
  };
  r.use = add(null, true);
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) r[m] = add(m.toUpperCase(), false);
  r.all = add(null, false);
  return r;
}
function call(fn: Fn, err: unknown, req: any, res: any, next: (e?: unknown) => void) {
  try {
    let out: unknown;
    if (err !== undefined) { if (fn.length === 4) out = fn(err, req, res, next); else return next(err); }
    else if (fn.length === 4) return next();
    else out = fn.handle ? fn.handle(req, res, next) : fn(req, res, next);
    if (out && typeof (out as Promise<unknown>).then === 'function') (out as Promise<unknown>).then(undefined, next);
  } catch (e) { next(e); }
}

export function Router() { return makeRouter(); }

function express() {
  const app = makeRouter(), settings: Record<string, unknown> = {};
  const routeGet = app.get;
  app.get = (path: string, ...fns: unknown[]) => (fns.length ? routeGet(path, ...fns) : settings[path]);
  app.set = (k: string, v: unknown) => { settings[k] = v; return app; };
  app.disable = (k: string) => app.set(k, false);
  return app;
}
const tooBig = () => Object.assign(new Error('too big'), { status: 413 });
const size = (limit: string | number = '100kb') => typeof limit === 'number' ? limit : parseFloat(limit) * ({ kb: 1024, mb: 1024 ** 2 } as Record<string, number>)[limit.replace(/[\d.]/g, '').toLowerCase()];
/** JSON bodies, like express.json(): other bodies are left for raw(). */
export function json(o: { limit?: string } = {}) {
  return (req: any, _res: any, next: (e?: unknown) => void) => {
    req.body = {};
    if (!/\bjson\b/.test(req.get('content-type') ?? '') || !req.rawBody?.length) return next();
    if (req.rawBody.length > size(o.limit)) return next(tooBig());
    try { req.body = JSON.parse(Buffer.from(req.rawBody).toString()); next(); }
    catch { next(Object.assign(new SyntaxError('bad json'), { status: 400 })); }
  };
}
export function raw(o: { limit?: string } = {}) {
  return (req: any, _res: any, next: (e?: unknown) => void) => {
    if (req.rawBody?.length > size(o.limit)) return next(tooBig());
    req.body = Buffer.from(req.rawBody ?? []); next();
  };
}
/** The static files are real files on the web server: nothing to do here. */
export const staticFiles = () => (_req: unknown, _res: unknown, next: () => void) => next();
express.json = json; express.raw = raw; express.static = staticFiles; express.Router = Router;
export default express;

const MIME: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' };

/** One request through the app, the way Node's http server would hand it over. */
export function request(app: any, o: { method: string; url: string; headers: Record<string, string>; body?: Uint8Array; secure: boolean; host: string },
  jar: Map<string, string>): Promise<{ status: number; headers: Record<string, string>; body: Uint8Array }> {
  return new Promise(done => {
    const u = new URL(o.url, 'http://preview');
    const headers: Record<string, string> = Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v]));
    headers.host = o.host;
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const req: any = {
      method: o.method.toUpperCase(), url: u.pathname + u.search, originalUrl: u.pathname + u.search, path: u.pathname, baseUrl: '',
      query: Object.fromEntries(u.searchParams), params: {}, headers, rawBody: o.body,
      get: (n: string) => headers[n.toLowerCase()], header: (n: string) => headers[n.toLowerCase()],
      ip: '127.0.0.1', secure: o.secure, protocol: o.secure ? 'https' : 'http', hostname: o.host.split(':')[0], socket: { remoteAddress: '127.0.0.1' },
    };
    const finish: (() => void)[] = [];
    const res: any = {
      req, statusCode: 200, headersSent: false, locals: {}, out: {} as Record<string, string>,
      status(n: number) { res.statusCode = n; return res; },
      set(k: string | Record<string, string>, v?: string) { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) res.out[a.toLowerCase()] = String(b); else res.out[k.toLowerCase()] = String(v); return res; },
      header(k: string, v: string) { return res.set(k, v); },
      setHeader(k: string, v: string) { res.set(k, v); },
      getHeader: (k: string) => res.out[k.toLowerCase()], get: (k: string) => res.out[k.toLowerCase()],
      type(t: string) { return res.set('content-type', MIME[t.replace(/^\./, '')] ?? t); },
      json(v: unknown) { if (!res.out['content-type']) res.type('json'); return res.send(JSON.stringify(v)); },
      send(b: unknown) {
        if (b !== null && typeof b === 'object' && !(b instanceof Uint8Array)) return res.json(b);
        if (!res.out['content-type']) res.type(b instanceof Uint8Array ? 'application/octet-stream' : 'html');
        return res.end(b);
      },
      end(b?: string | Uint8Array) {
        if (res.headersSent) return res;
        res.headersSent = true;
        const body = b === undefined || b === null ? new Uint8Array() : typeof b === 'string' ? Buffer.from(b) : b;
        done({ status: res.statusCode, headers: res.out, body });
        for (const f of finish) try { f(); } catch (e) { console.error(e); }
        return res;
      },
      redirect(to: string) { return res.status(302).set('location', to).end(); },
      cookie(name: string, value: string, opts: { maxAge?: number } = {}) { if (opts.maxAge !== undefined && opts.maxAge <= 0) jar.delete(name); else jar.set(name, value); return res; },
      clearCookie(name: string) { jar.delete(name); return res; },
      sendFile(p: string) {
        let data: Uint8Array;
        try { data = fs.readFileSync(p) as Uint8Array; } catch { return res.status(404).send("Not found"); }
        if (!res.out['content-type']) res.type(p.split('.').pop() ?? '');
        return res.end(data);
      },
      on(ev: string, f: () => void) { if (ev === 'finish') finish.push(f); return res; },
      once(ev: string, f: () => void) { return res.on(ev, f); },
    };
    app.handle(req, res, (err?: unknown) => {
      if (res.headersSent) return;
      if (err) console.error(err);
      res.status(err ? 500 : 404).type('txt').end(err ? 'Something went wrong' : `Cannot ${req.method} ${req.path}`);
    });
  });
}
