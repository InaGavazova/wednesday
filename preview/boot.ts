// The browser preview: the real Wednesday server runs inside this page, with an in-memory SQLite (sql.js).
// Nothing leaves the browser and nothing is kept: a reload starts again from the example content.
// - fetch() calls to the API are answered here, in the page;
// - images, the theme and other requests the page does not make with fetch() go through sw.js, which hands them back to this page.
import { useSqlJs } from './shims/sqlite.js';
import fs from './shims/fs.js';
import { Buffer } from './shims/buffer.js';
import { request } from './shims/express.js';
import FILES from 'preview-files';
import { openDb } from '../src/server/db.js';
import { seedWorkspaces } from '../src/server/seed.js';
import { seedStructure } from '../src/server/structure.js';
import { runTimed } from '../src/server/automations.js';
import { setupCode } from '../src/server/setup.js';
import { createApp } from '../src/server/app.js';

declare const initSqlJs: (o: { locateFile: (f: string) => string }) => Promise<any>;
/** What the server answers; everything else (app.js, styles, fonts) is a real file next to this page. */
const ROUTE = /^\/(api\/|mcp$|share\/|theme\.css|brand\/)/;
type Answer = { status: number; headers: Record<string, string>; body: Uint8Array };

async function main() {
  const here = new URL('.', location.href);
  useSqlJs(await initSqlJs({ locateFile: f => new URL(f, here).href }));
  for (const [p, text] of Object.entries(FILES)) fs.writeFileSync('/' + p, text);

  // the same start as src/server/index.ts
  const db = openDb();
  if (!db.prepare('SELECT 1 FROM workspaces').get()) seedWorkspaces(db);
  seedStructure(db);
  try { runTimed(db); } catch (e) { console.error(e); }
  const app = createApp(db), jar = new Map<string, string>();
  const call = async (method: string, url: string, headers: Record<string, string> = {}, body?: Uint8Array): Promise<Answer> => {
    let a = await request(app, { method, url, headers, body, secure: location.protocol === 'https:', host: location.host }, jar);
    for (let i = 0; i < 3 && a.status >= 300 && a.status < 400 && a.headers.location; i++) a = await request(app, { method: 'GET', url: a.headers.location, headers: {}, secure: location.protocol === 'https:', host: location.host }, jar);
    return a;
  };

  // the first run, through the normal setup: an admin account with the example content, already logged in
  const json = (o: unknown) => Buffer.from(JSON.stringify(o));
  const setup = await call('POST', '/api/setup', { 'content-type': 'application/json' },
    json({ code: setupCode(), name: 'Robin Example', email: 'robin@example.com', password: crypto.randomUUID(), system: 'Wednesday', demo: true }));
  if (setup.status !== 200) throw new Error('setup failed: ' + Buffer.from(setup.body).toString());

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const rq = new Request(input, init), u = new URL(rq.url);
    if (u.origin !== location.origin || !ROUTE.test(u.pathname)) return realFetch(input, init);
    // logging out of the preview starts it again (there is no password to log back in with)
    if (rq.method === 'POST' && u.pathname === '/api/logout') { location.reload(); return new Promise<Response>(() => {}); }
    const body = rq.method === 'GET' || rq.method === 'HEAD' ? undefined : new Uint8Array(await rq.arrayBuffer());
    const a = await call(rq.method, u.pathname + u.search, Object.fromEntries(rq.headers), body);
    return new Response([204, 205, 304].includes(a.status) ? null : a.body.slice(), { status: a.status, headers: a.headers });
  };

  // requests that are not fetch() (img, link, a new tab with a client link) come back from sw.js
  let sw = false;
  if ('serviceWorker' in navigator) {
    try {
      navigator.serviceWorker.addEventListener('message', async e => {
        if (e.data?.t !== 'wed') return;
        let a: Answer;
        try { a = await call(e.data.method, e.data.url, e.data.headers, e.data.body ? new Uint8Array(e.data.body) : undefined); }
        catch (err) { console.error(err); a = { status: 500, headers: {}, body: new Uint8Array() }; }
        const buf = a.body.slice().buffer;
        e.ports[0].postMessage({ status: a.status, headers: a.headers, body: buf }, [buf]);
      });
      navigator.serviceWorker.startMessages();
      await navigator.serviceWorker.register('sw.js', { scope: './' });
      sw = !!navigator.serviceWorker.controller || await new Promise<boolean>(done => {
        navigator.serviceWorker.addEventListener('controllerchange', () => done(true), { once: true });
        setTimeout(() => done(!!navigator.serviceWorker.controller), 4000);
      });
    } catch (e) { console.warn('No service worker: pictures and colour changes will not show in the preview.', e); }
  }

  // the page shell the server would send: its boot data, name, language and theme
  const shell = Buffer.from((await call('GET', '/')).body).toString();
  (window as any).WEDNESDAY = JSON.parse(/<script>window\.WEDNESDAY=([\s\S]*?)<\/script>/.exec(shell)![1]);
  document.documentElement.lang = /<html lang="([^"]*)"/.exec(shell)?.[1] ?? 'en';
  document.title = (/<title>([^<]*)<\/title>/.exec(shell)?.[1] ?? 'Wednesday') + ' · preview';
  const v = /theme\.css\?v=([^"]*)"/.exec(shell)?.[1] ?? '';
  if (sw) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="/theme.css?v=${v}" id="theme">`);
  else {
    const css = Buffer.from((await call('GET', '/theme.css')).body).toString();
    const s = document.createElement('style'); s.id = 'theme'; s.textContent = css; document.head.append(s);
  }

  document.getElementById('pvload')?.remove();
  const s = document.createElement('script');
  s.src = 'app.js';
  document.body.append(s);
}
main().catch(e => {
  console.error(e);
  const m = document.getElementById('pvload');
  if (m) m.textContent = 'The preview could not start in this browser. Try a current Chrome, Edge, Firefox or Safari.';
});
