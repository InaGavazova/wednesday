// The bug button in the top bar and its panel. It has its own element and clicks (data-bug), apart from the #pop popups.
import { _, _n } from './i18n.js';
import { S, api, avOne, esc, isAdmin, toast, upload } from './state.js';

type Status = 'open' | 'progress' | 'fixed';
type Pic = { id: string; name: string };
type Reply = { id: number; user_id: number | null; user_name: string | null; text: string; created_at: string };
type Bug = Reply & { files: Pic[]; status: Status; replies: Reply[] };

const ICON = '<svg class="lic" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.3 5.6a2.7 2.7 0 015.4 0M5.2 5.6h7.6v4.9a3.8 3.8 0 01-7.6 0zM9 8v6.3M5.2 7.2L2.8 5.6M12.8 7.2l2.4-1.6M5.2 9.9H2.4M12.8 9.9h2.8M5.9 12.6l-2.4 2M12.1 12.6l2.4 2M7 3.1L5.8 1.8M11 3.1l1.2-1.3"/></svg>';
const PIC = '<svg class="lic" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.7" cy="6.5" r="1"/><path d="M2.5 12l3.7-3.2 2.3 2 2.2-2.1 3 2.8"/></svg>';
const NAMES: Record<Status, string> = { open: _('Open'), progress: _('In progress'), fixed: _('Fixed') };
const TABS: (Status | 'all')[] = ['open', 'progress', 'fixed', 'all'];

let open = 0, list: Bug[] = [], tab: Status | 'all' = 'open', row = 0, replying = false, draft = '', sure = false;
let pics: (Pic & { src: string })[] = [], busy = 0;

const $q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const panel = () => document.getElementById('bugs');
const url = (f: Pic) => `/api/files/${esc(f.id)}?n=${encodeURIComponent(f.name)}`;
const utc = (s: string) => new Date(s.replace(' ', 'T') + 'Z');
function ago(s: string) {
  const m = Math.max(0, Math.floor((Date.now() - utc(s).getTime()) / 60000));
  return m < 1 ? _('now') : m < 60 ? _('{n}m', { n: m }) : m < 1440 ? _('{n}h', { n: Math.floor(m / 60) }) : _('{n}d', { n: Math.floor(m / 1440) });
}
const when = (s: string) => `<time title="${esc(utc(s).toLocaleString())}">${ago(s)}</time>`;
const face = (r: Reply) => avOne((S.users.find(u => u.id === r.user_id) ?? { id: 0, name: r.user_name ?? '?' }) as any);

export async function loadBugCount() {
  try { open = (await api<{ open: number }>('GET', '/api/bugs/count')).open; } catch { open = 0; }
}
const badge = () => (open ? `<b data-testid="bug-count">${open}</b>` : '');
export const bugButton = () => `<button class="bell bugb ${panel() ? 'on' : ''}" data-bug="toggle" aria-label="${_('Bugs')}" title="${_('Bugs')}" aria-expanded="${!!panel()}" data-testid="bug-button">${ICON}${badge()}</button>`;

function bugHTML(b: Bug) {
  const on = row === b.id, text = b.text || _('Picture');
  const act = (k: string, label: string, v = '', cls = 'g') => `<button class="btn ${cls}" data-bug="${k}" data-v="${v}">${label}</button>`;
  const to: Record<Status, string> = { open: act('status', _('Reopen'), 'open'), progress: act('status', _('Mark in progress'), 'progress'), fixed: act('status', _('Mark fixed'), 'fixed') };
  return `<div class="bug ${on ? 'on' : ''}" data-id="${b.id}"><button class="bugrow" data-bug="row" aria-expanded="${on}">${face(b)}<span class="bugt">${esc(text)}</span>${b.files.length ? `<i title="${_('Picture')}">${PIC}</i>` : ''}${when(b.created_at)}<span class="bugst ${b.status}">${NAMES[b.status]}</span></button>
  ${on ? `<div class="bugd"><small>${esc(b.user_name ?? _('Former member'))}</small>${b.text ? `<p>${esc(b.text)}</p>` : ''}
    ${b.files.map(f => `<a href="${url(f)}" target="_blank" rel="noopener" title="${_('Open full size')}"><img src="${url(f)}" alt="${esc(f.name)}"></a>`).join('')}
    ${b.replies.map(r => `<div class="bugr">${face(r)}<div><small><b>${esc(r.user_name ?? _('Former member'))}</b> ${when(r.created_at)}</small><p>${esc(r.text)}</p></div></div>`).join('')}
    ${replying ? `<textarea id="bugreply" placeholder="${_('Write a reply')}" aria-label="${_('Write a reply')}">${esc(draft)}</textarea>` : ''}
    <div class="buga">${replying ? act('send', _('Send'), '', '') + act('noreply', _('Cancel')) : (['progress', 'fixed', 'open'] as Status[]).filter(s => s !== b.status).map(s => to[s]).join('') + act('reply', _('Reply'))
      + (isAdmin() || b.user_id === S.me?.id ? `<button class="btn g bugx" data-bug="${sure ? 'delete' : 'ask'}">${sure ? _('Yes, delete') : _('Delete')}</button>` : '')}</div></div>` : ''}</div>`;
}
/** Redraw the parts that change; the text being written above stays. */
function draw() {
  const p = panel(); if (!p) return;
  const n = (k: string) => list.filter(b => k === 'all' || b.status === k).length;
  open = n('open');
  const btn = $q('[data-testid=bug-button]');
  if (btn) { btn.querySelector('b')?.remove(); btn.insertAdjacentHTML('beforeend', badge()); }
  $q('#bugn')!.textContent = _('{n} open', { n: open });
  $q('#bugtabs')!.innerHTML = TABS.map(k => `<button class="${tab === k ? 'on' : ''}" data-bug="tab" data-v="${k}" aria-pressed="${tab === k}">${k === 'all' ? _('All') : `${NAMES[k]} (${n(k)})`}</button>`).join('');
  const rows = list.filter(b => tab === 'all' || b.status === tab);
  $q('#buglist')!.innerHTML = rows.map(bugHTML).join('') || `<p class="note">${tab === 'open' ? _('No open bugs.') : _('Nothing here.')}</p>`;
}
function drawPics() {
  const h = $q('#bugpics'); if (!h) return;
  h.innerHTML = pics.map((f, i) => `<span><img src="${f.src}" alt="${esc(f.name)}"><button data-bug="unpic" data-v="${i}" aria-label="${_('Remove {name}', { name: esc(f.name) })}">✕</button></span>`).join('') + (busy ? `<small>${_('Uploading…')}</small>` : '');
  $q<HTMLButtonElement>('[data-bug=add]')!.disabled = busy > 0;
}
async function reload() { list = (await api<{ bugs: Bug[] }>('GET', '/api/bugs')).bugs; draw(); }
function place() {
  const p = panel(), r = $q('[data-testid=bug-button]')?.getBoundingClientRect();
  if (!p || !r) return;
  p.style.top = r.bottom + 8 + 'px';
  p.style.left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - p.offsetWidth - 8)) + 'px';
}
function mark() { const b = $q('[data-testid=bug-button]'); b?.classList.toggle('on', !!panel()); b?.setAttribute('aria-expanded', String(!!panel())); }
export function closeBugs() { panel()?.remove(); mark(); }
export async function openBugs() {
  if (panel()) return;
  tab = 'open'; row = 0; replying = sure = false; draft = ''; pics = [];
  document.body.insertAdjacentHTML('beforeend', `<div id="bugs" role="dialog" aria-label="${_('Bugs')}"><div class="bugh"><b>${_('Bugs')}</b><span id="bugn"></span></div>
    <div class="bugc"><textarea id="bugtext" maxlength="5000" placeholder="${_('What went wrong? Where were you?')}" aria-label="${_('What went wrong? Where were you?')}"></textarea><div id="bugpics"></div>
      <div class="bugf"><label>${PIC}${_('Add picture or paste')}<input type="file" id="bugfile" accept="image/png,image/jpeg,image/gif,image/webp" multiple></label><button class="btn" data-bug="add">${_('Add bug')}</button></div></div>
    <div id="bugtabs"></div><div id="buglist"></div></div>`);
  mark(); place();
  $q('#bugtext')!.focus();
  try { await reload(); } catch (e: any) { toast(e.message); }
}

async function addPics(files: File[]) {
  for (const f of files) {
    const ext = /^image\/(png|jpeg|gif|webp)$/.exec(f.type)?.[1];
    if (!ext || pics.length + busy >= 5) { toast(_('Only pictures can be added, up to 5')); continue; }
    busy++; drawPics();
    const name = /\.(png|jpe?g|gif|webp)$/i.test(f.name) ? f.name : `picture.${ext}`;
    try { const u = await upload(new File([f], name, { type: f.type })); pics.push({ id: u.id, name: u.name, src: URL.createObjectURL(f) }); } catch (e: any) { toast(e.message); }
    busy--; drawPics();
  }
}

async function act(k: string, t: HTMLElement) {
  const id = Number(t.closest<HTMLElement>('.bug')?.dataset.id), v = t.dataset.v ?? '';
  if (k === 'toggle') return panel() ? closeBugs() : openBugs();
  if (k === 'tab') { tab = v as typeof tab; row = 0; replying = sure = false; return draw(); }
  if (k === 'row') { row = row === id ? 0 : id; replying = sure = false; draft = ''; return draw(); }
  if (k === 'reply' || k === 'noreply') { replying = k === 'reply'; sure = false; draft = ''; draw(); $q('#bugreply')?.focus(); return; }
  if (k === 'ask') { sure = true; return draw(); }
  if (k === 'unpic') { pics.splice(Number(v), 1); return drawPics(); }
  const b = t as HTMLButtonElement;
  if (b.disabled) return;
  b.disabled = true; // no double clicks
  try {
    if (k === 'add') {
      const box = $q<HTMLTextAreaElement>('#bugtext')!;
      await api('POST', '/api/bugs', { text: box.value, files: pics });
      box.value = ''; pics = []; drawPics(); tab = 'open'; row = 0; toast(_('Bug added'));
    } else if (k === 'send') { await api('POST', `/api/bugs/${id}/replies`, { text: draft }); replying = false; draft = ''; }
    else if (k === 'status') { await api('PATCH', `/api/bugs/${id}`, { status: v }); toast(_('Moved to {name}', { name: NAMES[v as Status] })); if (tab !== 'all') row = 0; }
    else if (k === 'delete') { await api('DELETE', `/api/bugs/${id}`); row = 0; sure = false; toast(_('Deleted')); }
    await reload();
  } catch (e: any) { toast(e.message); } finally { b.disabled = false; }
}

document.addEventListener('click', e => {
  const path = e.composedPath(), t = (e.target as Element).closest?.<HTMLElement>('[data-bug]'), p = panel();
  if (t) void act(t.dataset.bug!, t);
  else if (p && !path.includes(p) && !path.includes(document.getElementById('toast')!)) closeBugs();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && panel()) { e.stopImmediatePropagation(); closeBugs(); $q('[data-testid=bug-button]')?.focus(); } });
document.addEventListener('input', e => { const t = e.target as HTMLTextAreaElement; if (t.id === 'bugreply') draft = t.value; });
document.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.id === 'bugfile') { const f = [...t.files!]; t.value = ''; void addPics(f); } });
document.addEventListener('paste', e => {
  const f = [...(e.clipboardData?.files ?? [])].filter(x => x.type.startsWith('image/'));
  if (f.length && panel()?.contains(e.target as Node)) { e.preventDefault(); void addPics(f); }
});
window.addEventListener('resize', place);
