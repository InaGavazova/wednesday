// The preview's service worker. It keeps nothing: it hands the requests that the page does not make with fetch()
// (images, the theme, a client link in a new tab) to the page, where the server runs, and gets the answer back.
// Absolute paths in the CSS (/fonts/..., /underline.svg) are fetched from the preview's own folder.
// typed loosely: the project's types are for pages (DOM), not for workers
const self = globalThis as any;
type FetchEvent = { request: Request; clientId: string; respondWith(r: Promise<Response>): void };
const ROUTE = /^\/(api\/|mcp$|share\/|theme\.css|brand\/)/;
const BASE = new URL(self.registration.scope).pathname;

self.addEventListener('install', () => { void self.skipWaiting(); });
self.addEventListener('activate', (e: any) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e: FetchEvent) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (ROUTE.test(u.pathname)) e.respondWith(toPage(e, u));
  else if (!u.pathname.startsWith(BASE)) e.respondWith(fetch(BASE + u.pathname.slice(1) + u.search));
});

async function toPage(e: FetchEvent, u: URL) {
  const page = (e.clientId && await self.clients.get(e.clientId)) || (await self.clients.matchAll({ type: 'window' })).find((c: any) => new URL(c.url).pathname.startsWith(BASE));
  if (!page) return new Response('Open the preview first: this only works while the preview page is open.', { status: 503, headers: { 'content-type': 'text/plain' } });
  const body = e.request.method === 'GET' || e.request.method === 'HEAD' ? undefined : await e.request.arrayBuffer();
  const ch = new MessageChannel();
  const answer = new Promise<{ status: number; headers: Record<string, string>; body: ArrayBuffer }>((done, fail) => {
    ch.port1.onmessage = m => done(m.data);
    setTimeout(() => fail(new Error('the preview page did not answer')), 20_000);
  });
  page.postMessage({ t: 'wed', method: e.request.method, url: u.pathname + u.search, headers: Object.fromEntries(e.request.headers), body }, [ch.port2, ...(body ? [body] : [])]);
  try {
    const a = await answer;
    return new Response([204, 205, 304].includes(a.status) ? null : a.body, { status: a.status, headers: a.headers });
  } catch { return new Response('The preview page did not answer.', { status: 504 }); }
}
