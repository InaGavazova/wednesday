// The client: layout (top bar, workspace dropdown + tree, board with views,
// updates drawer) running on the real API.
import { CLIP, PIN, GRID, PLUS, LIST, wsIcon, wsTint, TINTS, emojiGrid, avOne, upload, fileTag, fileHTML, S, $, esc, href, fd, api, toast, sel, resetDDR, DDR, isAdmin, avs, firstName, today, MF, BELL, CHEV, type User, type Workspace, type Full, type Col, type Item, type View, type Filter } from './state.js';
import { TB, boardInfoHTML, calZoom, groupByCols, match, colWidthCSS, pinIdx, viewIdx, boardHTML, curView, TYPE_LABEL, ADDABLE, dated, dateCol, SUMS, UNITS } from './board-view.js';
import { BOOT, _, _n } from './i18n.js';
import { brandChange, brandClick, brandingHTML, logoHTML, onBrandChange } from './brand.js';
import { bugButton, loadBugCount, openBugs } from './bugs.js';
import { forgetKey, keysClick, keysHTML } from './keys.js';
import { UL, autoSentence, abReady, PG, myWorkHTML, archiveHTML, permsHTML, autosHTML, agentsHTML, usersHTML, profileHTML, templatesHTML, workspacesHTML, NU, inviteHTML, DEPTS, deps, type MyWork } from './pages.js';

const GCOL = ['#579bfc', '#00c875', '#fdab3d', '#9d50dd', '#ff007f', '#037f4c', '#66ccff', '#784bd1'];
const LCOL = ['#fdab3d', '#00c875', '#df2f4a', '#579bfc', '#9d50dd', '#ff007f', '#037f4c', '#ffcb00', '#66ccff', '#333333'];
let unread = 0;
let MW: MyWork | null = null;

// ---------------------------------------------------------------- boot, login
async function boot() {
  if (BOOT.setup) return renderSetup();
  try { S.me = (await api<{ user: User }>('GET', '/api/me')).user; } catch { S.me = null; }
  if (!S.me) return renderLogin();
  if (S.me.must_change_password) return renderPassword(true);
  await loadBase();
  route();
}
async function loadBase() {
  [S.users, S.tree] = await Promise.all([
    api<{ users: User[] }>('GET', '/api/users').then(r => r.users),
    api<{ workspaces: Workspace[] }>('GET', '/api/workspaces').then(r => r.workspaces),
  ]);
  await Promise.all([loadNotifs(), loadBugCount()]);
}
/** Users changed (edit / deactivate / delete): reload the people list everyone picks from */
async function refreshUsers() { S.users = (await api<{ users: User[] }>('GET', '/api/users')).users; }
async function loadNotifs() {
  try { unread = (await api<{ unread: number }>('GET', '/api/notifications')).unread; } catch { unread = 0; }
}

function bare(html: string) {
  $('top').style.display = 'none'; // login and password pages: only the centred logo above the form
  $('side').style.display = 'none';
  $('main').innerHTML = `<div class="auth-page">${logoHTML()}${html}</div>`;
}
function renderLogin(msg = '') {
  bare(`<form class="card auth-card" id="login"><h1 style="font-size:22px">${_('Log in')}</h1>
    <label>${_('Email')}<input name="email" type="email" autocomplete="username" required></label>
    <label>${_('Password')}<input name="password" type="password" autocomplete="current-password" required></label>
    <p class="error" data-testid="login-error">${esc(msg)}</p><button class="btn" type="submit">${_('Log in')}</button></form>`);
  ($('login') as HTMLFormElement).onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    try { S.me = (await api<{ user: User }>('POST', '/api/login', { email: f.get('email'), password: f.get('password') })).user; boot(); }
    catch (err: any) { renderLogin(err.message); }
  };
}
/** First run: create the admin account. The code comes from the server log (the link there fills it in). */
function renderSetup(msg = '', v: Record<string, string> = {}) {
  const code = v.code ?? decodeURIComponent(/^#setup=(.+)$/.exec(location.hash)?.[1] ?? '');
  bare(`<form class="card auth-card" id="setup"><h1 style="font-size:22px">${_('Welcome! Create the admin account')}</h1>
    <label>${_('Setup code')}<input name="code" type="text" autocomplete="off" value="${esc(code)}" required><small>${_('Printed in the server log when the app starts.')}</small></label>
    <label>${_('Your name')}<input name="name" type="text" autocomplete="name" maxlength="80" value="${esc(v.name ?? '')}" required></label>
    <label>${_('Email')}<input name="email" type="email" autocomplete="username" value="${esc(v.email ?? '')}" required></label>
    <label>${_('Password (8+ characters)')}<input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
    <label>${_('Name of the system')}<input name="system" type="text" maxlength="40" value="${esc(v.system ?? BOOT.brand.name)}"><small>${_('You can change it later in Admin > Branding.')}</small></label>
    <label class="chk"><input name="demo" type="checkbox" ${v.name === undefined || v.demo ? 'checked' : ''}> ${_('Add example content to look around')}</label>
    <p class="error" data-testid="setup-error">${esc(msg)}</p><button class="btn" type="submit">${_('Create account')}</button></form>`);
  ($('setup') as HTMLFormElement).onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target as HTMLFormElement)) as Record<string, string>;
    try {
      await api('POST', '/api/setup', { ...f, demo: !!f.demo });
      location.replace(location.pathname); // a fresh page, with the new name and without the code in the address
    } catch (err: any) { renderSetup(err.message, f); }
  };
}
function renderPassword(first: boolean, msg = '') {
  bare(`<form class="card auth-card" id="pw"><h1 style="font-size:20px">${first ? `Welcome, ${esc(firstName(S.me!.name))}! Choose your own password` : _('Change password')}</h1>
    <label>${_('Current password')}<input name="current" type="password" autocomplete="current-password" required></label>
    <label>${_('New password (8+ characters)')}<input name="next" type="password" autocomplete="new-password" minlength="8" required></label>
    <p class="error" data-testid="pw-error">${esc(msg)}</p><button class="btn" type="submit">${_('Save password')}</button>${first ? '' : `<button class="btn g" type="button" data-a="go" data-id="pg-mywork">${_('Cancel')}</button>`}</form>`);
  ($('pw') as HTMLFormElement).onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    try {
      await api('POST', '/api/me/password', { current: f.get('current'), next: f.get('next') });
      if (location.hash === '#pg-mywork') boot(); else location.hash = '#pg-mywork';
      if (first) boot();
    } catch (err: any) { renderPassword(first, err.message); }
  };
}

// ---------------------------------------------------------------- routing
const allBoards = () => S.tree.flatMap(w => w.boards);
// "My schedule" next to My work opens the person's own schedule board.
const mySchedule = () => allBoards().find(b => b.key === `s-u${S.me?.id}`);
const wsOfBoard = (id: number) => S.tree.find(w => w.boards.some(b => b.id === id));
function idFromHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) {
    // Profile setting: open My schedule after login
    const start = JSON.parse(S.me?.prefs || '{}').start, ms = start === 'mysched' ? mySchedule() : undefined;
    return ms ? 'b' + ms.id : 'pg-mywork';
  }
  if (/^b\d+$/.test(h)) return h;
  const byKey = allBoards().find(b => b.key === h);
  if (byKey) return byKey.kind === 'page' ? h : 'b' + byKey.id;
  return h;
}
async function route() {
  if (!S.me || S.me.must_change_password) return;
  S.cur = idFromHash();
  S.q = ''; S.person = 0; S.client = false; S.sel.clear();
  // the updates drawer closes on navigation (only a notification opens it on the target board).
  S.upd = S.keep.openUpd ?? null; S.keep.openUpd = null;
  if (S.cur.startsWith('b')) {
    const id = Number(S.cur.slice(1));
    try { S.board = await api<Full>('GET', `/api/boards/${id}/full`); } catch { S.board = null; }
    const w = wsOfBoard(id) ?? S.tree.find(x => x.id === S.board?.board.workspace_id);
    // an archived project opens under Archive, not as an active board
    if ((S.board?.board as any)?.archived) S.ws = 'archive';
    else if (w) S.ws = w.key;
  } else {
    S.board = null;
    const pb = allBoards().find(b => b.key === S.cur);
    if (pb) S.ws = S.tree.find(w => w.id === pb.workspace_id)!.key;
    else if (ADMIN_PAGES.includes(S.cur) && isAdmin()) S.ws = 'admin';
    if (S.cur === 'pg-mywork') MW = await api<MyWork>('GET', '/api/mywork');
  }
  render();
}
function go(id: string) {
  const target = '#' + id;
  if (location.hash === target) route(); else location.hash = target;
  $('side').classList.remove('open');
}
window.addEventListener('hashchange', () => route());
async function reloadBoard() {
  if (!S.board) return;
  try { S.board = await api<Full>('GET', `/api/boards/${S.board.board.id}/full`); } catch { S.board = null; }
  await render();
}
async function reloadTree() {
  S.tree = (await api<{ workspaces: Workspace[] }>('GET', '/api/workspaces')).workspaces;
}

// ---------------------------------------------------------------- render
function renderTop() {
  $('top').style.display = '';
  $('top').innerHTML = `<button class="btn g menu" data-a="menu" aria-label="${_('Toggle navigation')}">☰</button>${logoHTML()}<span class="sp"></span>
    ${bugButton()}<button class="bell" data-a="bell" aria-label="${_('Notifications')}" data-testid="bell">${BELL}${unread ? `<b>${unread}</b>` : ''}</button>
    <button class="who" data-a="go" data-id="pg-profile" aria-label="${_('Your profile')}">${avOne(S.me!)}<span class="lbl" data-testid="who">${esc(S.me!.name)}</span></button><button class="btn g" data-a="logout">${_('Log out')}</button>`;
}
// the admin pages live in an admin-only "Admin" workspace (not a section in every sidebar)
const ADMIN_PAGES = ['pg-branding', 'pg-users', 'pg-perms', 'pg-wspaces', 'pg-autos', 'pg-templates', 'pg-agents'];
const ADMIN_WS = { id: 0, key: 'admin', name: _('Admin'), emoji: '🛠️', level: 'view', folders: [], boards: [] } as unknown as Workspace;
const wsList = () => (isAdmin() ? [...S.tree, ADMIN_WS] : S.tree);
const firstBoard = (w: Workspace) => { const b = w.boards[0]; return b ? (b.kind === 'page' ? b.key! : 'b' + b.id) : null; };
const SRCH = '<svg class="lic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7" cy="7" r="5"/><path d="M11 11l3.5 3.5"/></svg>';
const wsPins = (): string[] => { try { return JSON.parse(localStorage.getItem('wspins') || '[]'); } catch { return []; } };
// the open switcher (search, Pinned workspaces with a pin, the others, a sticky footer)
function wsPanel() {
  const pins = wsPins();
  const row = (x: Workspace) => `<div class="wsr ${x.key === S.ws ? 'on' : ''}" data-n="${esc(x.name.toLowerCase())}"><button class="pl wsrow" data-a="wsgo" data-k="${esc(x.key)}" data-n="${esc(x.name.toLowerCase())}">${wsIcon(x)}<span>${esc(x.name)}</span></button><button class="wspin ${pins.includes(x.key) ? 'on' : ''}" data-a="wspin" data-k="${esc(x.key)}" aria-label="${pins.includes(x.key) ? _('Unpin') : _('Pin')} ${esc(x.name)}" data-tip="${pins.includes(x.key) ? _('Unpin') : _('Pin')}">${PIN}</button></div>`;
  const pinned = wsList().filter(x => pins.includes(x.key)), rest = wsList().filter(x => !pins.includes(x.key));
  return `<div class="wsph"><input type="text" id="lsq" class="lsq" placeholder="${_('Search for a workspace')}" aria-label="${_('Search workspaces')}" autocomplete="off"></div><div class="wspl">`
    + (pinned.length ? `<div class="pop-sec">${_('Pinned workspaces')}</div>${pinned.map(row).join('')}` : '')
    + (rest.length ? `<div class="pop-sec">${pinned.length ? _('Other workspaces') : _('My workspaces')}</div>${rest.map(row).join('')}` : '')
    + `</div><div class="wsfoot"><button class="pl" data-a="wsall">${GRID}${_('Browse all')}</button>${isAdmin() ? `<button class="pl" data-a="wsadd">${PLUS}${_('Add workspace')}</button>` : ''}</div>`;
}
function wsPrev() {
  const b = document.getElementById('wsprev'); if (!b) return;
  const emo = val('wse').trim(), col = (pop().querySelector('.gsw.on') as HTMLElement | null)?.dataset.col ?? TINTS[0];
  b.textContent = emo || (val('wsn').trim()[0] ?? 'N').toUpperCase();
  b.style.background = col; b.style.color = '#111';
  b.classList.toggle('emo', !!emo);
}
// workspace icon = emoji, or a coloured square with the initial
// wsIcon lives in state.ts
function renderSide() {
  const side = $('side');
  side.style.display = '';
  const vis = wsList();
  if (!vis.length) { side.innerHTML = `<button class="nav mw ${S.cur === 'pg-mywork' ? 'on' : ''}" data-a="go" data-id="pg-mywork">${_('My work')}</button><p class="desc">${_('You have no workspaces yet. Ask an admin for access.')}</p>`; return; }
  if (!vis.find(w => w.key === S.ws)) S.ws = vis[0].key;
  const w = vis.find(x => x.key === S.ws)!, wed = w.level === 'edit';
  const ms = mySchedule();
  // a small button collapses / expands the sidebar (remembered on this computer)
  document.body.classList.toggle('sidec', localStorage.getItem('sidec') === '1');
  // header row "Workspace · ⋯ · 🔍 · «" (the « replaces the floating ‹); collapsed = a small » to open it again
  const sbqOn = !!(S.keep.sbqOn || S.keep.sbq);
  let h = (document.body.classList.contains('sidec') ? `<button class="sidetg" data-a="sidetg" aria-label="${_('Expand the sidebar')}" data-tip="${_('Expand')}">»</button>` : '')
    + `<button class="nav mw ${S.cur === 'pg-mywork' ? 'on' : ''}" data-a="go" data-id="pg-mywork">${_('My work')}</button>${ms ? `<button class="nav mw ${S.cur === 'b' + ms.id ? 'on' : ''}" data-a="go" data-id="b${ms.id}" title="${esc(ms.name)}">${_('My schedule')}</button>` : ''}`
    + `<div class="sidehd"><span>${_('Workspace')}</span><button class="shb" data-a="wsmenu" aria-label="${_('Sidebar menu')}" data-tip="${_('Menu')}">⋯</button><button class="shb ${sbqOn ? 'on' : ''}" data-a="sbqtg" aria-label="${_('Search boards')}" data-tip="${_('Search')}">${SRCH}</button><button class="shb" data-a="sidetg" aria-label="${_('Collapse the sidebar')}" data-tip="${_('Collapse')}">«</button></div>`
    + `<div class="wsline"><button class="dd wide wsbtn" data-a="wssw" aria-label="${_('Workspace')}">${wsIcon(w)}<span>${esc(w.name)}</span>${CHEV}</button>${wed ? `<button class="wsplus" data-a="wsplus" aria-label="${_('Add a board')}" data-tip="${_('Add')}">+</button>` : ''}</div>`;
  if (w.key === 'projects' && wed) h += `<button class="btn y wide" data-a="cproj">+ ${_('Create project')}</button>`;
  // board search in the sidebar (under the switcher; on Projects under "+ Create project")
  if (sbqOn) h += `<input type="search" id="sbq" class="sbq" placeholder="${_('Search boards')}" aria-label="${_('Search boards')}" value="${esc(S.keep.sbq ?? '')}" autocomplete="off">`;
  if (wed && (w.key === 'marketing' || ((w as any).templates ?? []).length)) h += `<button class="btn y wide" data-a="cmkt">+ ${_('Create from template')}</button>`;
  const sections: [string, number | null][] = [['', null], ...w.folders.map(f => [f.name, f.id] as [string, number])];
  let fi = 0;
  for (const [fname, fid] of sections) {
    const bs = w.boards.filter(b => b.folder_id === fid);
    if (!bs.length && (!fname || w.key === 'archive')) continue; // archived boards are cards on the page, not rows here
    if (fname) h += `<div class="fold" data-fid="${fid}"><i class="shp s${fi++ % 3}"></i><span>${esc(fname)}</span></div>`;
    bs.forEach(b => {
      const id = b.kind === 'page' ? b.key! : 'b' + b.id;
      const drag = wed && b.level === 'edit';
      h += `<div class="nrow ${S.cur === id ? 'on' : ''}" ${drag ? `draggable="true" data-bid="${b.id}"` : ''} data-fid="${fid ?? ''}"><button class="nav ${fname ? '' : 'top0'}" data-a="go" data-id="${id}" title="${esc(b.name)}">${esc(b.name)}</button>${b.kind === 'board' && b.level === 'edit' ? `<button class="more" data-a="bmenu" data-id="${b.id}" aria-label="${_('Board menu for {name}', { name: esc(b.name) })}">⋯</button>` : ''}</div>`;
    });
  }
  if (wed && !['archive'].includes(w.key)) h += `<button class="nav top0 add" data-a="badd">+ ${_('Add board')}</button>`;
  if (w.key === 'admin' && isAdmin()) { ADMIN_PAGES.forEach(id => h += `<div class="nrow ${S.cur === id ? 'on' : ''}"><button class="nav top0" data-a="go" data-id="${id}">${PG[id]}</button></div>`); }
  side.innerHTML = h + '<div class="sidegrip" aria-hidden="true"></div>';
  if (S.keep.sbq) sideFilter(S.keep.sbq);
}
function sideFilter(q: string) {
  const qq = q.trim().toLowerCase();
  let fold: HTMLElement | null = null, any = false;
  const flush = () => { if (fold) fold.hidden = !!qq && !any; };
  for (const el of [...$('side').children] as HTMLElement[]) {
    if (el.classList.contains('fold')) { flush(); fold = el; any = false; continue; }
    if (el.tagName === 'H4') { flush(); fold = null; break; }
    if (el.classList.contains('nrow')) { const hit = !qq || (el.textContent ?? '').toLowerCase().includes(qq); el.hidden = !hit; if (hit) any = true; }
  }
  flush();
}

async function render() {
  if (!S.me) return;
  if (S.cur === 'account') { renderPassword(false); return; }
  resetDDR();
  renderTop();
  renderSide();
  const m = $('main'), id = S.cur;
  // keep the horizontal scroll of tables (and the page scroll) when a cell edit re-renders the board
  const sameView = (m as any)._v === id;
  const keep = sameView ? { tw: [...m.querySelectorAll<HTMLElement>('.tw, .gt')].map(e => e.scrollLeft), y: window.scrollY, my: m.scrollTop } : null;
  if (id.startsWith('b')) m.innerHTML = S.board ? boardHTML(S.board) : noAccess();
  else if (id === 'pg-mywork') m.innerHTML = MW ? myWorkHTML(MW) : '';
  else if (id === 'pg-archive') m.innerHTML = await archiveHTML();
  else if (id === 'pg-branding' && isAdmin()) m.innerHTML = await brandingHTML();
  else if (id === 'pg-perms' && isAdmin()) m.innerHTML = await permsHTML();
  else if (id === 'pg-autos' && isAdmin()) m.innerHTML = await autosHTML();
  else if (id === 'pg-agents' && isAdmin()) m.innerHTML = await agentsHTML();
  else if (id === 'pg-users' && isAdmin()) m.innerHTML = await usersHTML();
  else if (id === 'pg-templates' && isAdmin()) m.innerHTML = await templatesHTML();
  else if (id === 'pg-wspaces' && isAdmin()) m.innerHTML = workspacesHTML();
  else if (id === 'pg-wsall') m.innerHTML = `<h1>${_('All workspaces')}</h1><div class="wsall">${S.tree.map(x => `<div class="card wscard" role="button" tabindex="0" data-a="wsgo" data-k="${esc(x.key)}">${wsIcon(x)}<b>${esc(x.name)}</b><small>${_n(x.boards.filter(b => b.kind !== 'page').length, '{n} board', '{n} boards')}</small>${isAdmin() ? `<button class="wscm" data-a="wscmenu" data-id="${x.id}" aria-label="${_('Options for {name}', { name: esc(x.name) })}">⋯</button>` : ''}</div>`).join('')}</div>`;
  else if (id === 'pg-profile') m.innerHTML = profileHTML() + await keysHTML().catch(() => '');
  else m.innerHTML = noAccess();
  if (id !== 'pg-profile') forgetKey();
  (m as any)._v = id;
  if (keep) {
    m.querySelectorAll<HTMLElement>('.tw, .gt').forEach((e, i) => { if (keep.tw[i]) e.scrollLeft = keep.tw[i]; });
    m.scrollTop = keep.my; window.scrollTo({ top: keep.y });
  }
  await renderDrawer();
}
const noAccess = () => `<h1>${_('No access')}</h1><p class="desc">${_('{name} has no access to this page. An admin can grant it per workspace or per board in Permissions.', { name: esc(S.me!.name) })}</p>`;

// ---------------------------------------------------------------- updates drawer
// updates panel: Updates / Files / Activity tabs, write box on top with
// formatting, @mention autocomplete while typing, replies and likes.
const ACT: Record<string, string> = { item_created: _('created the item'), renamed: _('renamed it'), item_moved_in: _('moved it here'), done_archived: _('marked it Done and archived it') };
/** automation toasts link to the board the item went to. */
function hubFiles() {
  const box = document.getElementById('hfiles');
  if (box) box.innerHTML = (S.keep.hub?.files ?? []).map((f: any, i: number) => `<span class="fchip">${CLIP}${esc(f.name)}<button data-a="hubfx" data-i="${i}" aria-label="${_('Remove {name}', { name: esc(f.name) })}">✕</button></span>`).join('');
}
// short text + a plain underlined "Go to board"
function autoToast(a: { done: string[]; to?: { id: number; name: string } }, undo?: string) {
  const bid = a.to?.id ?? S.board?.board.id;
  if (a.to) toast(/\bmove/i.test(a.done[0] ?? '') ? _('1 item moved to {group}', { group: a.to.name }) : _('Item created in {name}', { name: a.to.name }), { label: _('Go to board'), go: 'b' + a.to.id }, undo);
  else toast(_('Automation: ') + a.done[0], bid ? { label: _('Go to board'), go: 'b' + bid } : null, undo);
}
export function fmtUpdate(t: string) {
  return esc(t)
    .replace(/\[\[file:([a-f0-9]{32}(?:\.[a-z0-9]{1,8})?)\|([^\]]*)\]\]/g, (_m, id, n) => fileHTML(id, n))
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\s)_(.+?)_(?=\s|$)/g, '$1<i>$2</i>')
    .replace(/(^|[\s>])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>')
    .replace(/(^|\s)@([\p{L}]+)/gu, '$1<span class="men">@$2</span>')
    .split('\n').map(l => (l.startsWith('- ') ? '<span class="bul">•</span> ' + l.slice(2) : l)).join('<br>');
}
const emptyPane = (title: string, text: string) => `<div class="uempty"><img src="/brand/mark.svg" alt="" width="64" height="64"><b>${title}</b><p>${text}</p></div>`;
async function renderDrawer() {
  const d = $('drawer');
  if (!S.upd) { d.className = ''; d.innerHTML = ''; return; }
  const { itemId, boardId } = S.upd;
  const tab = S.keep.dtab ?? 'updates'; // Updates · Files · Activity Log
  let people: number[] = [];
  let body = '', title = '', sub = '', count = 0;
  try {
    const F = S.board?.board.id === boardId ? S.board : await api<Full>('GET', `/api/boards/${boardId}/full`);
    const it = F.items.find(i => i.id === itemId);
    title = it?.name ?? '';
    const pc = F.columns.find(c => c.type === 'people');
    people = pc && Array.isArray(it?.values[pc.id]) ? it!.values[pc.id] : [];
    sub = `${F.board.name} · ${F.groups.find(g => g.id === it?.group_id)?.name ?? ''}`;
    const ups = (await api<{ updates: any[] }>('GET', `/api/items/${itemId}/updates`)).updates;
    count = ups.filter(u => !u.parent_id).length;
    if (tab === 'updates') {
      const like = (u: any) => `<button class="lnk ${u.liked ? 'on' : ''}" data-a="ulike" data-id="${u.id}" title="${esc(u.liked_by ?? '')}">👍 ${_('Like')}${u.likes ? ' ' + u.likes : ''}</button>`;
      const one = (u: any) => `<div class="who">${avs([u.user_id])}<span>${esc(u.user_name)}</span><small>${esc(u.created_at.slice(0, 16))}</small></div><div class="ubody">${fmtUpdate(u.body)}</div>`;
      const top = ups.filter(u => !u.parent_id).reverse(); // newest first
      body = `<div class="ued">${S.keep.replyTo ? `<span class="lbl">${_('Replying ·')} <button class="lnk" data-a="replyx">${_('cancel')}</button></span>` : ''}
        <div class="ubox"><textarea id="ut" placeholder="${_('Write an update and mention others with @')}" aria-label="${_('Write an update')}">${esc(S.keep.ut || '')}</textarea>
        <div class="utb"><button class="ui-ic" data-a="fmt" data-f="at" data-tip="${_('Mention')}" aria-label="${_('Mention someone')}">@</button><label class="ui-ic" data-tip="${_('Attach a file')}" aria-label="${_('Attach a file')}">${CLIP}<input type="file" id="uf" multiple hidden></label><span class="usep"></span><button class="ui-ic" data-a="fmt" data-f="b" data-tip="${_('Bold')}" aria-label="${_('Bold')}"><b>B</b></button><button class="ui-ic" data-a="fmt" data-f="i" data-tip="${_('Italic')}" aria-label="${_('Italic')}"><i>I</i></button><button class="ui-ic" data-a="fmt" data-f="ul" data-tip="${_('Bullet list')}" aria-label="${_('Bullet list')}">${LIST}</button><span style="flex:1"></span><button class="btn upost" data-a="upost">${_('Update')}</button></div></div>
        <div id="mac" class="mac" role="listbox"></div>
        <div class="mchips" aria-label="${_('Quick mention')}">${S.users.filter(u => u.id !== S.me!.id && u.active !== 0 && u.kind !== 'agent').map(u => `<button class="cb" data-a="ment" data-u="${u.id}">${avOne(u, 'av sm')}@${esc(firstName(u.name))}</button>`).join('')}</div>
        <div class="atts">${(S.keep.att ?? []).map((f: any, i: number) => `<span class="fchip">${CLIP}${esc(f.name)}<button data-a="attx" data-i="${i}" aria-label="${_('Remove {name}', { name: esc(f.name) })}">✕</button></span>`).join('')}</div>
        </div>
        <div class="th">${top.length ? top.map(u => `<div class="up" data-up="${u.id}">${one(u)}<div class="acts">${like(u)}<button class="lnk" data-a="reply" data-id="${u.id}">${_('Reply')}</button></div>${ups.filter(r => r.parent_id === u.id).map(r => `<div class="rep">${one(r)}<div class="acts">${like(r)}</div></div>`).join('')}</div>`).join('') : emptyPane(_('Start the conversation'), _('Write the first update or tag a teammate with&nbsp;@'))}</div>`;
    } else if (tab === 'files') {
      const { files } = await api<{ files: any[] }>('GET', `/api/items/${itemId}/files`);
      body = `<div class="th">${files.length ? files.map(f => `<div class="file"><span class="lic" style="background:#3BA3C6">F</span><span style="flex:1;min-width:0"><a href="${href(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a><small>${esc(f.source)}</small></span></div>`).join('') : emptyPane(_('No files yet'), _('Add them in a Files or Link column, or paste a link in an update'))}</div>`;
    } else {
      const { activity } = await api<{ activity: any[] }>('GET', `/api/items/${itemId}/activity`);
      const ft = (a: any) => a.detail.from_text || a.detail.to_text ? `: ${a.detail.from_text ? esc(a.detail.from_text) + ' → ' : ''}${esc(a.detail.to_text || _('empty'))}` : '';
      const what = (a: any) => a.detail.text ? esc(a.detail.text) : a.action === 'value_changed' ? `${_('changed {column}', { column: esc(a.detail.column) })}${ft(a)}` : a.action === 'automation' ? _('automation: {rule}', { rule: esc(a.detail.rule) }) : a.action === 'moved_to_group' ? _('moved it to {group}', { group: esc(a.detail.group) }) : esc(ACT[a.action] ?? a.action.replace(/_/g, ' '));
      body = `<div class="th">${activity.length ? activity.map(a => `<div class="act"><b>${esc(a.user_name ?? BOOT.brand.name)}</b> ${what(a)}<small>${esc(a.created_at.slice(0, 16))}</small></div>`).join('') : `<p class="desc">${_('Nothing has happened here yet.')}</p>`}</div>`;
    }
  } catch { S.upd = null; d.className = ''; return; }
  d.className = 'open';
  const tb = (k: string, l: string) => `<button class="tab ${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}" data-a="dtab" data-k="${k}">${l}</button>`;
  d.innerHTML = `<header><button class="dx" data-a="updx" aria-label="${_('Close updates')}">✕</button><div class="dttl"><b>${esc(title)}</b></div>
    <div class="dsubs">${people.length ? avs(people) : ''}<span class="dsep"></span><button class="ui-ic" data-a="dmore" aria-label="${_('More')}">⋯</button></div></header>
    <div class="dtabs" role="tablist">${tb('updates', _('Updates') + (count ? ' / ' + count : ''))}${tb('files', _('Files'))}${tb('activity', _('Activity Log'))}</div>${body}`;
}
function macShow() {
  const ta = document.getElementById('ut') as HTMLTextAreaElement | null, box = document.getElementById('mac');
  if (!ta || !box) return;
  const m = /(^|\s)@([\p{L}]*)$/u.exec(ta.value.slice(0, ta.selectionStart ?? ta.value.length));
  if (!m) { box.innerHTML = ''; return; }
  // popup style: white, 8px radius, shadow, search, avatar + name rows, hover, ↑↓ Enter
  const q = m[2].toLowerCase();
  const us = S.users.filter(u => u.active !== 0 && u.id !== S.me!.id && u.kind !== 'agent' && u.name.toLowerCase().split(' ').some(w => w.startsWith(q))).slice(0, 8);
  if (q !== S.keep.macQ) { S.keep.macQ = q; S.keep.macI = 0; }
  const ub = ta.closest<HTMLElement>('.ubox'); if (ub) box.style.top = `${ub.offsetTop + ub.offsetHeight + 4}px`; // under the write box
  const k = Math.min(S.keep.macI ?? 0, Math.max(0, us.length - 1));
  box.innerHTML = `<div class="macs">${TB.search}<span>${q ? esc(m[2]) : `<span class="desc">${_('Search people')}</span>`}</span></div>`
    + (us.length ? us.map((u, i) => `<button class="macr ${i === k ? 'on' : ''}" data-a="macpick" data-u="${u.id}" role="option" aria-selected="${i === k}">${avs([u.id])}<span>${esc(u.name)}</span></button>`).join('') : `<div class="macn">${_('No one found')}</div>`);
}

// ---------------------------------------------------------------- Connect boards / Mirror / Dependency
const relTarget = (c: Col) => c.settings.board_id ? Number(c.settings.board_id) : c.settings.board_key ? allBoards().find(b => b.key === c.settings.board_key)?.id ?? null : null;
function relSetup(type: string) {
  const cc = colOf(PS.c);
  if (type === 'board_relation') openPop(PS.el, `<div class="pop-sec">${_('Connect to board')}</div>` + allBoards().filter(b => b.kind === 'board' && b.id !== S.board!.board.id).map(b => `<button class="pl ${relTarget(cc) === b.id ? 'on' : ''}" data-a="relboard" data-b="${b.id}">${esc(b.name)}</button>`).join(''));
  else {
    const rels = S.board!.columns.filter(x => x.type === 'board_relation');
    openPop(PS.el, rels.length ? `<div class="pop-sec">${_('Mirror through')}</div>` + rels.map(x => `<button class="pl ${Number(cc.settings.rel) === x.id ? 'on' : ''}" data-a="mirrel" data-r="${x.id}">${esc(x.title)}</button>`).join('') : `<p class="desc">${_('Add a Connect boards column first, then choose what to mirror.')}</p>`);
  }
}
function relPop(el: Element, q: string) {
  const cur: number[] = itemOf(PS.i).values[PS.c] || [];
  const list = (PS.rel as { id: number; name: string }[]).filter(x => !q || x.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  openPop(el, `<input type="text" id="relq" placeholder="${_('Search items')}" aria-label="${_('Search items')}" value="${esc(q)}">` + list.map(x => `<button class="pl ${cur.includes(x.id) ? 'on' : ''}" data-a="relpick" data-v="${x.id}">${cur.includes(x.id) ? '✓ ' : ''}${esc(x.name)}</button>`).join(''));
  const inp = document.getElementById('relq') as HTMLInputElement;
  inp.focus(); inp.setSelectionRange(q.length, q.length);
  inp.oninput = () => relPop(el, inp.value);
}

// ---------------------------------------------------------------- popovers (#pop)
const pop = () => $('pop');
let PI: ((v: string) => void) | null = null, PC: (() => void) | null = null;
let PS: any = null, DP: any = null;
// the popup stays attached to its cell while the page scrolls, and a second click on its opener closes it
let popFrom: Element | null = null;
function placePop() {
  const p = pop(), el = popFrom;
  if (!el || p.style.display !== 'block' || p.classList.contains('pmodal')) return;
  if (!el.isConnected) return;
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) { closePop(); return; }
  // the status label popup sits centred on its cell, 4px away; everything else starts at the left edge, 10px away
  const lab = !!p.querySelector('.lblocks'), gap = lab ? 4 : 10, w = p.getBoundingClientRect().width;
  p.style.left = Math.max(8, Math.min(lab ? r.left + (r.width - w) / 2 : r.left, innerWidth - w - 8)) + 'px';
  const ph = p.offsetHeight || 240;
  const below = r.bottom + gap + ph <= innerHeight, up = !below && (!lab || r.top - gap - ph >= 8 || r.top > innerHeight - r.bottom);
  p.style.top = (up ? Math.max(8, r.top - ph - gap) : lab ? Math.max(8, Math.min(r.bottom + gap, innerHeight - ph - 8)) : r.bottom + gap) + 'px';
  popArrow(r, up);
}
// big modals get a dimmed backdrop and the page behind does not scroll;
// a click on the backdrop, Esc or ✕ closes them. Small popovers keep following their cell.
function syncModal() {
  const p = pop(), on = p.style.display === 'block' && p.classList.contains('pmodal');
  let bk = document.getElementById('pback');
  if (on && !bk) { bk = document.createElement('div'); bk.id = 'pback'; bk.addEventListener('click', () => closePop()); document.body.appendChild(bk); }
  if (bk) bk.style.display = on ? 'block' : 'none';
  if (!on && NU.done && p.style.display !== 'block') { NU.done = undefined; void render(); } // Invite closed by Esc / backdrop: refresh Users
  document.body.classList.toggle('modal-open', on || !!document.querySelector('.hubov'));
}
new MutationObserver(syncModal).observe(pop(), { attributes: true, attributeFilter: ['class', 'style'] });
new MutationObserver(() => document.body.classList.toggle('modal-open', !!document.querySelector('.hubov') || (pop().style.display === 'block' && pop().classList.contains('pmodal')))).observe(document.getElementById('main') ?? document.body, { childList: true, subtree: true });
// keep the popup (and its arrow) placed when its content changes size
new ResizeObserver(() => placePop()).observe(pop());
// a small arrow from the popup to its cell, where it fits
// no popup arrow at all
function popArrow(_r?: DOMRect, _up = false) { document.getElementById('parr')?.remove(); }
/** the labels in the status popup are as wide as the column, so they sit right under its edges. */
function sizeLabels(el: Element) {
  const p = pop(), box = p.querySelector<HTMLElement>('.lblocks');
  if (!box) return;
  const r = el.getBoundingClientRect();
  const set = (w: number) => p.style.setProperty('--lw', w + 'px');
  set(el.closest('.mwt') ? Math.min(220, r.width) : r.width); // Status on My work takes all the free space: cap it there
  // a column dragged narrower than its labels: the popup still shows them in full
  const more = Math.max(0, ...[...box.querySelectorAll<HTMLElement>('.lblk')].map(b => b.scrollWidth - b.clientWidth));
  if (more) set(box.querySelector('.lblk')!.getBoundingClientRect().width + more);
  // a list too long for the space above and below the cell goes in two columns
  box.classList.remove('two');
  box.classList.toggle('two', p.offsetHeight > Math.max(innerHeight - r.bottom, r.top) - 12);
}
function openPop(el: Element, html: string) {
  const p = pop();
  p.classList.remove('pmodal', 'lwide', 'wspop', 'npop', 'bdpop'); p.style.width = '';
  p.innerHTML = html;
  p.style.display = 'block';
  popFrom = el.closest('#pop') ? popFrom : el;
  if (!el.closest('#pop')) { sizeLabels(el); placePop(); }
}
const closePop = () => {
  const ae = document.activeElement as HTMLElement | null;
  if (ae?.dataset?.f === 'bdesc') ae.blur(); // Esc while typing a description: save it before the popover hides
  pop().style.display = 'none'; popFrom = null; popArrow(); };
window.addEventListener('scroll', placePop, true);
window.addEventListener('resize', placePop);
function popInput(el: Element, label: string, v: string, cb: (v: string) => void, ph = '') {
  PI = cb;
  openPop(el, `<div class="pf"><b>${esc(label)}</b><input type="text" id="pin" value="${esc(v || '')}" placeholder="${esc(ph)}" aria-label="${esc(label)}"><div class="dph"><span></span><button class="btn" data-a="pinok">${_('Save')}</button></div></div>`);
  setTimeout(() => { const i = document.getElementById('pin') as HTMLInputElement | null; i?.focus(); i?.select(); });
}
function popConfirm(el: Element, text: string, cb: () => void, ok = _('Delete')) {
  PC = cb;
  openPop(el, `<div class="pf"><b>${esc(text)}</b><div class="dph"><button class="btn g" data-a="pcno">${_('Cancel')}</button><button class="btn" style="background:var(--danger);border-color:var(--danger)" data-a="pcok">${esc(ok)}</button></div></div>`);
}
// "Dec 10, 2026"
const fdl = (ds: string) => { const [y, m, d] = String(ds).split('-').map(Number); return y && m && d ? `${MF[m - 1].slice(0, 3)} ${d}, ${y}` : ''; };
function openCal(el: Element | null, v: any, range: boolean, cb: (v: any) => void) {
  const base = (range ? v?.from : v) || today();
  DP = { y: +base.slice(0, 4), m: +base.slice(5, 7) - 1, val: v, range, cb, first: null };
  if (el) openPop(el, `<div style="width:240px;height:${range ? 340 : 290}px"></div>`);
  drawCal();
}
function drawCal() {
  const { y, m } = DP, first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), td = today();
  const on = (ds: string) => (DP.range ? (DP.first ? ds === DP.first : !!(DP.val && DP.val.from <= ds && ds <= DP.val.to)) : ds === DP.val);
  // a range shows Start / End inputs above the calendar (1st click = start, 2nd = end)
  const se = DP.range ? `<div class="dpse"><span class="dpf ${DP.first || !DP.val ? 'on' : ''}"><small>${_('Start')}</small>${DP.first ? fdl(DP.first) : DP.val?.from ? fdl(DP.val.from) : _('Pick a date')}</span><span class="dpf ${DP.first ? 'on' : ''}"><small>${_('End')}</small>${DP.first ? _('Pick a date') : DP.val?.to ? fdl(DP.val.to) : _('Pick a date')}</span></div>` : '';
  let h = se + `<div class="dp"><div class="dph"><button class="cb" data-a="dpm" data-d="-1" aria-label="${_('Previous month')}">‹</button><b>${MF[m]} ${y}</b><button class="cb" data-a="dpm" data-d="1" aria-label="${_('Next month')}">›</button></div><div class="dpg">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<i>${x}</i>`).join('')}${'<i></i>'.repeat(first)}`;
  for (let d = 1; d <= n; d++) { const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; h += `<button class="dpd ${on(ds) ? 'on' : ''} ${ds === td ? 'tdy' : ''}" data-a="dpd" data-d="${ds}">${d}</button>`; }
  pop().innerHTML = h + `</div><div class="dph"><small>${DP.range ? (DP.first ? _('Now pick the end date') : _('Pick the start date')) : ''}</small><button class="cb" data-a="dptoday">${_('Today')}</button><button class="cb" data-a="dpc">${_('Clear')}</button></div></div>`;
}

// Calendar view entry. changing the section applies at once (no Save); "Done" archives the item.
function calForm(el: Element | null) {
  const o = S.keep.cf, F = S.board!;
  const html = `<div class="pf"><b>${o.id ? _('Edit entry') : _('Add on ') + fd(o.d)}</b><input type="text" id="cfn" value="${esc(o.n || '')}" placeholder="${_('Project or task name')}" aria-label="${_('Name')}">
    <div>${F.groups.map(g => `<button class="gch ${g.id === o.g ? 'on' : ''}" data-a="cfg" data-g="${g.id}" style="--gc:${esc(g.color)}">${esc(g.name)}</button>`).join('')}</div>
    ${o.id ? `<button class="cb" data-a="cfdate">${_('Date: {d} · change', { d: fd(o.d) })}</button>` : ''}
    <div class="dph">${o.id ? `<button class="cb" data-a="cfdel">${_('Delete')}</button><button class="btn y" data-a="cfdone">${_('Done')}</button>` : `<span></span><button class="btn" data-a="cfok">${_('Add')}</button>`}</div></div>`;
  if (el) openPop(el, html); else pop().innerHTML = html;
  setTimeout(() => (document.getElementById('cfn') as HTMLInputElement | null)?.focus());
}

let TPLS: { key: string; name: string }[] = [], PFOLD: string[] = []; // templates and folders offered by the server
function cprojForm(el: Element | null) {
  const o = S.keep.cp;
  const html = `<div class="pf"><b>${_('Create a project')}</b><span class="lbl">${_('Template')}</span><div>${TPLS.map(x => `<button class="gch ${o.tpl === x.key ? 'on' : ''}" data-a="cpt" data-k="${x.key}" style="--gc:var(--ink)">${esc(x.name)}</button>`).join('')}</div>
    <input type="text" id="cpn" value="${esc(o.n || '')}" placeholder="${_('1001 | Client or project name')}" aria-label="${_('Project name')}">
    <span class="lbl">${_('Folder')}</span><div>${PFOLD.map(n => `<button class="gch ${o.f === n ? 'on' : ''}" data-a="cpf" data-k="${esc(n)}" style="--gc:var(--link)">${esc(n)}</button>`).join('')}</div>
    <div class="dph"><span></span><button class="btn" data-a="cpok">${_('Create')}</button></div></div>`;
  if (el) openPop(el, html); else pop().innerHTML = html;
  setTimeout(() => (document.getElementById('cpn') as HTMLInputElement | null)?.focus());
}
// templates of the open workspace: Marketing's template boards plus every board someone saved as a template
const mktTemplates = () => { const w = S.tree.find(x => x.key === S.ws); return [...(w?.key === 'marketing' ? w.boards.filter(b => b.kind === 'board' && /template/i.test(b.name)) : []), ...((w as any)?.templates ?? []).map((t: any) => ({ ...t, folder_id: null, saved: true }))]; };
// one entry per template (a saved template with the same name as a board template showed twice)
const mktUnique = () => { const seen = new Set<string>(); return mktTemplates().filter(b => { const k = b.name.trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); };
function mktForm(el: Element | null) {
  const o = S.keep.mk, w = S.tree.find(x => x.key === S.ws)!;
  const fname = (b: { folder_id: number | null }) => w.folders.find(f => f.id === b.folder_id)?.name ?? '';
  const html = `<div class="pf"><b>${_('Create from template')}</b><div>${mktUnique().map(b => `<button class="gch ${o.src === b.id ? 'on' : ''}" data-a="mkt" data-b="${b.id}" style="--gc:var(--ink)">${esc(b.name)}</button>`).join('')}</div>
    <input type="text" id="mkn" value="${esc(o.n || '')}" placeholder="${_('January')}" aria-label="${_('Board name')}">
    <div class="dph"><span></span><button class="btn" data-a="mkok">${_('Create')}</button></div></div>`;
  if (el) openPop(el, html); else pop().innerHTML = html;
  setTimeout(() => (document.getElementById('mkn') as HTMLInputElement | null)?.focus());
}

const colOf = (id: number) => S.board!.columns.find(c => c.id === id)!;
const itemOf = (id: number) => S.board!.items.find(i => i.id === id)!;
async function setVal(it: Item, c: Col, v: any) {
  try {
    const out = await api<{ value: any; undo?: string; automation?: { done: string[]; to?: { id: number; name: string } } }>('PUT', `/api/items/${it.id}/values/${c.id}`, { value: v });
    if (out.value === null) delete it.values[c.id]; else it.values[c.id] = out.value;
    if ((out as any).fx_error) toast((out as any).fx_error);
    if ((out as any).reload) { await reloadBoard(); return; }
    if (out.automation?.done.length) { autoToast(out.automation, out.undo); await reloadBoard(); return; }
  } catch (e: any) { toast(e.message); }
  await render();
}
const val = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';

// ---------------------------------------------------------------- events
const ADDLAB = `<div class="addlab"><input type="text" id="newlab" placeholder="${_('New label')}" aria-label="${_('New label')}"><button class="cb" data-a="labadd">${_('Add')}</button></div>`;
const GPAL = ['#037f4c', '#00c875', '#9cd326', '#cab641', '#ffcb00', '#784bd1', '#9d50dd', '#007eb5', '#579bfc', '#66ccff', '#bb3354', '#df2f4a', '#ff007f', '#ff5ac4', '#ff642e', '#fdab3d', '#7f5347', '#c4c4c4', '#757575', '#333333'];
// Pickers. Status: solid colour blocks + search + "Edit labels".
// Dropdown: search "Search or add options", selected grey pills with ✕, plain option list, "Edit options".
const txtOn = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff'; const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#111' : '#fff'; };
const BUCKET = '<svg class="lic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 7.5 7.5 3l5 5-4.5 4.5a1.4 1.4 0 0 1-2 0l-3-3a1.4 1.4 0 0 1 0-2zM12.5 8.5 3 7.5M13.5 10.5s1 1.3 1 2a1 1 0 0 1-2 0c0-.7 1-2 1-2z" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const PENCIL = '<svg class="lic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l.6-2.6L10.8 3.2a1.2 1.2 0 0 1 1.7 0l.3.3a1.2 1.2 0 0 1 0 1.7L5.6 12.4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
function labelPicker(cc: Col, it: Item) {
  const status = cc.type === 'status';
  const list: any[] = (status ? cc.settings.labels : cc.settings.options) ?? [];
  const sel: number[] = status ? [] : (it.values[cc.id] || []);
  const ph = status ? _('Search labels') : _('Search or add options');
  const search = `<input type="text" id="lsq" class="lsq" placeholder="${ph}" aria-label="${ph}" autocomplete="off">`;
  const create = '<button class="pl lcreate" data-a="labnew" hidden></button>';
  // one column of solid blocks, grey empty block last, "✎ Edit Labels" centred; search when more than 8
  if (status) return (list.length > 8 ? search : '') + `<div class="lblocks">${list.map(l => `<button class="lblk" data-a="pick" data-v="${l.id}" data-n="${esc(String(l.label).toLowerCase())}" style="background:${esc(l.color)};color:#fff">${esc(l.label) || '&nbsp;'}</button>`).join('')}<button class="lblk lclr" data-a="pick" data-v="" aria-label="${_('Clear')}"></button></div>`
    + (list.length > 8 ? create : '') + `<div class="lfoot"><button class="lnk ledit" data-a="labedit">${PENCIL} ${_('Edit Labels')}</button></div>`;
  const lab = (id: number) => list.find(o => o.id === id)?.label ?? '';
  void lab;
  // like the Users > Department popup: title, a plain list with ✓, two columns when long; search past 8
  return `<div class="pop-sec">${esc(cc.title)}</div>` + (list.length > 8 ? search : '')
    + `<div class="lopts ${list.length > 8 ? 'two' : ''}">${list.map(o => `<button class="pl lopt ${sel.includes(o.id) ? 'on' : ''}" data-a="pick" data-v="${o.id}" data-n="${esc(String(o.label).toLowerCase())}">${sel.includes(o.id) ? '<b class="lck">✓</b>' : ''}${esc(o.label)}</button>`).join('')}</div>`
    + create + `<div class="lfoot"><button class="lnk ledit" data-a="labedit">${PENCIL} ${_('Edit options')}</button></div>`;
}
// edit mode: two columns; left a bordered row per label (paint-bucket colour square, name input, ⋯ → Delete), right "+ New label"; Apply centred
const leRow = (status: boolean, l: any) => `<div class="lerow" data-id="${l.id ?? ''}">${status ? `<button class="lcol" data-a="lcolp" data-col="${esc(l.color)}" style="background:${esc(l.color)}" aria-label="${_('Label colour')}">${BUCKET}</button>` : ''}<input type="text" class="lein" value="${esc(l.label ?? '')}" aria-label="${_('Label name')}" placeholder="${_('Label name')}"><button class="lmore" data-a="lemore" aria-label="${_('More')}">⋯</button>${l.id != null && l.id !== '' ? `<button class="ldel" data-a="labdel" data-v="${l.id}" hidden>${_('Delete')}</button>` : ''}</div>`;
function labelEditor(cc: Col) {
  const status = cc.type === 'status';
  const list: any[] = (status ? cc.settings.labels : cc.settings.options) ?? [];
  return `<div class="le2"><div id="ledit">${list.map(l => leRow(status, l)).join('')}${status ? `<div class="lerow ldef"><span class="lcol" style="background:#c4c4c4">${BUCKET}</span><span class="lein">${_('Default Label')}</span></div>` : ''}</div>
    <div><button class="lnew" data-a="lenew">+ ${_('New label')}</button></div></div>
    <div class="lapply"><button class="lnk" data-a="leapply">${_('Apply')}</button></div>`;
}
const focusLsq = () => setTimeout(() => (document.getElementById('lsq') as HTMLInputElement | null)?.focus());
const KEEP_POP = ['umenu', 'uedit', 'udeact', 'udel', 'wscmenu', 'wsedit', 'wsemo', 'wsemoset', 'invopen', 'invkind', 'invjob', 'invdep', 'invlvl', 'invcopy', 'nuadd', 'afcal', 'afcalm', 'afday', 'afadd', 'afgrp', 'afdel', 'afclear', 'afquick', 'wspin', 'wsicon', 'colcolor', 'fsave', 'gsq', 'labdel', 'pbadd', 'pbset', 'btpl', 'tpldel', 'hubfx', 'vmenu', 'vren', 'vdel', 'bsgrp', 'bsbrd', 'bsdel', 'relset', 'mirrel', 'rel', 'relpick', 'hubadd', 'hubedit', 'summ', 'macpick', 'fmt', 'bnewmonth', 'cpt', 'cpf', 'mkt', 'ddo', 'st', 'pp', 'dd', 'dt', 'tl', 'lnk', 'file', 'bmenu', 'gmenu', 'colm', 'coladd', 'imenu', 'cday', 'cev', 'cproj', 'cmkt', 'badd', 'setlink', 'bell', 'fadd', 'vadd', 'mwdate', 'mwst', 'pwreset', 'parchive'];
// ---- sidebar drag and drop: reorder boards, drop on a folder name to move the board into it
let dragB = 0;
// drag a calendar entry to another day; drag a column header to reorder
let dragEv: { id: number; from: string } | null = null;
const addDaysISO = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
document.addEventListener('dragstart', e => {
  const t = e.target as HTMLElement;
  const ev = t.closest?.<HTMLElement>('[data-ev]');
  if (ev) { dragEv = { id: Number(ev.dataset.ev), from: ev.closest<HTMLElement>('[data-d]')?.dataset.d ?? '' }; e.dataTransfer?.setData('text/plain', 'ev'); return; }
});
// column headers: press and move sideways (more than 6px) to drag; a plain click still renames
document.addEventListener('pointerdown', e => {
  const t = e.target as HTMLElement;
  const th = t.closest?.<HTMLElement>('th.cdrag[data-cw]');
  if (!th || t.closest('[data-rz], .more') || e.button !== 0 || !S.board) return;
  const x0 = e.clientX, id = Number(th.dataset.cw);
  let on = false, over: HTMLElement | null = null;
  const move = (ev: PointerEvent) => {
    if (!on && Math.abs(ev.clientX - x0) < 6) return;
    if (!on) { on = true; th.classList.add('dragging'); document.body.classList.add('coldrag'); (document.activeElement as HTMLElement | null)?.blur?.(); getSelection()?.removeAllRanges(); }
    ev.preventDefault();
    const h = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('th[data-cw]') ?? null;
    if (h !== over) { over?.classList.remove('dropover'); over = h && h !== th ? h : null; over?.classList.add('dropover'); }
  };
  const up = async () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
    th.classList.remove('dragging'); document.body.classList.remove('coldrag'); over?.classList.remove('dropover');
    if (!on || !over || !S.board) return;
    const F = S.board, target = Number(over.dataset.cw);
    const order = F.columns.filter(c => !c.is_subitem).sort((a, b) => a.position - b.position).map(c => c.id).filter(x => x !== id);
    order.splice(order.indexOf(target), 0, id);
    for (const [i, cid] of order.entries()) { const c = F.columns.find(x => x.id === cid)!; if (c.position !== i) { c.position = i; await api('PATCH', `/api/columns/${cid}`, { position: i }); } }
    await reloadBoard();
  };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
// drag view tabs to reorder (saved per board)
let vDrag: HTMLElement | null = null;
document.addEventListener('dragstart', e => { const r = (e.target as HTMLElement).closest?.<HTMLElement>('.tabw[data-vi]'); if (r && r.draggable) { vDrag = r; r.classList.add('drag'); e.dataTransfer?.setData('text/plain', 'view'); } });
document.addEventListener('dragover', e => {
  if (!vDrag) return;
  const r = (e.target as HTMLElement).closest?.<HTMLElement>('.tabw[data-vi]');
  if (!r || r === vDrag || r.parentElement !== vDrag.parentElement) return;
  e.preventDefault();
  const b = r.getBoundingClientRect();
  r.parentElement!.insertBefore(vDrag, e.clientX < b.left + b.width / 2 ? r : r.nextSibling);
});
document.addEventListener('drop', e => { if (vDrag) e.preventDefault(); });
document.addEventListener('dragend', async () => {
  if (!vDrag || !S.board) return;
  const box = vDrag.parentElement!; vDrag.classList.remove('drag'); vDrag = null;
  const F = S.board, order = [...box.querySelectorAll<HTMLElement>('.tabw[data-vi]')].map(x => Number(x.dataset.vi));
  if (order.every((x, i) => x === i)) return;
  const cur = viewIdx(F), vs = order.map(i => F.board.views[i]);
  F.board.views = vs; S.view[F.board.id] = order.indexOf(cur);
  await api('PATCH', `/api/boards/${F.board.id}`, { views: vs });
  render();
});
// Admin > Workspaces: drag rows to reorder
let wsDrag: HTMLElement | null = null;
document.addEventListener('dragstart', e => { const r = (e.target as HTMLElement).closest?.<HTMLElement>('.wsadr'); if (r) { wsDrag = r; r.classList.add('drag'); e.dataTransfer?.setData('text/plain', r.dataset.wsid!); } });
document.addEventListener('dragover', e => {
  if (!wsDrag) return;
  const r = (e.target as HTMLElement).closest?.<HTMLElement>('.wsadr');
  if (!r || r === wsDrag) return;
  e.preventDefault();
  const b = r.getBoundingClientRect();
  r.parentElement!.insertBefore(wsDrag, e.clientY < b.top + b.height / 2 ? r : r.nextSibling);
});
document.addEventListener('drop', e => { if (wsDrag) e.preventDefault(); });
document.addEventListener('dragend', async () => {
  if (!wsDrag) return;
  const box = wsDrag.parentElement!; wsDrag.classList.remove('drag'); wsDrag = null;
  const ids = [...box.querySelectorAll<HTMLElement>('.wsadr')].map(x => Number(x.dataset.wsid));
  await api('POST', '/api/workspaces/order', { ids }); await reloadTree(); toast(_('Order saved')); render();
});
// My work: drag a header edge to resize that column in every section (remembered on this computer)
document.addEventListener('pointerdown', e => {
  const h = (e.target as HTMLElement).closest?.<HTMLElement>('[data-mwrz]');
  if (!h || e.button !== 0) return;
  e.preventDefault();
  const k = Number(h.dataset.mwrz), th = h.parentElement!, x0 = e.clientX, w0 = th.getBoundingClientRect().width;
  const move = (ev: PointerEvent) => {
    const w = Math.max(70, Math.min(700, Math.round(w0 + ev.clientX - x0)));
    document.querySelectorAll<HTMLElement>('.mwt').forEach(t => t.style.setProperty('--m' + k, w + 'px'));
    const ws: number[] = JSON.parse(localStorage.getItem('mwcols2') || '[]'); ws[k] = w; localStorage.setItem('mwcols2', JSON.stringify(ws));
  };
  const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
// drag the sidebar's edge to resize it (remembered on this computer)
document.documentElement.style.setProperty('--sidew', (Number(localStorage.getItem('sidew')) || 268) + 'px');
document.addEventListener('pointerdown', e => {
  if (!(e.target as HTMLElement).closest?.('.sidegrip') || e.button !== 0) return;
  e.preventDefault();
  document.body.classList.add('sideresize');
  const move = (ev: PointerEvent) => { const w = Math.max(200, Math.min(480, ev.clientX)); document.documentElement.style.setProperty('--sidew', w + 'px'); localStorage.setItem('sidew', String(w)); };
  const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.body.classList.remove('sideresize'); };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
// drag a row by its ⋮⋮ handle: ghost row + insertion line; drop into another group moves it (Undo toast)
document.addEventListener('pointerdown', e => {
  const t = e.target as HTMLElement;
  const hd = t.closest?.<HTMLElement>('.rdrag');
  if (!hd || e.button !== 0 || !S.board) return;
  const tr = hd.closest<HTMLElement>('tr[data-i]')!, id = Number(tr.dataset.i), y0 = e.clientY;
  let on = false, ghost: HTMLElement | null = null, line: HTMLElement | null = null, drop: { g: number; index: number } | null = null;
  const move = (ev: PointerEvent) => {
    if (!on && Math.abs(ev.clientY - y0) < 6) return;
    if (!on) {
      on = true; document.body.classList.add('rowdrag'); getSelection()?.removeAllRanges();
      ghost = document.createElement('div'); ghost.className = 'rghost'; ghost.textContent = itemOf(id)?.name ?? ''; document.body.appendChild(ghost);
      line = document.createElement('div'); line.className = 'rline'; document.body.appendChild(line);
    }
    ev.preventDefault();
    ghost!.style.left = ev.clientX + 12 + 'px'; ghost!.style.top = ev.clientY + 4 + 'px';
    const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
    const sec = el?.closest<HTMLElement>('section.grp[data-g]');
    if (!sec) { line!.style.display = 'none'; drop = null; return; }
    const g = Number(sec.dataset.g);
    const rows = [...sec.querySelectorAll<HTMLElement>('tbody tr[data-i]')].filter(r => !itemOf(Number(r.dataset.i))?.parent_id && Number(r.dataset.i) !== id);
    let index = rows.length, ref: HTMLElement | undefined;
    for (const [k, r] of rows.entries()) { const b = r.getBoundingClientRect(); if (ev.clientY < b.top + b.height / 2) { index = k; ref = r; break; } }
    const anchor = ref ?? rows[rows.length - 1] ?? sec.querySelector<HTMLElement>('tbody') ?? sec;
    const b = anchor.getBoundingClientRect();
    line!.style.display = 'block'; line!.style.left = b.left + 'px'; line!.style.width = b.width + 'px'; line!.style.top = (ref ? b.top : b.bottom) - 1 + 'px';
    drop = { g, index };
  };
  const up = async () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
    document.body.classList.remove('rowdrag'); ghost?.remove(); line?.remove();
    if (!on || !drop || !S.board) return;
    const it0 = itemOf(id), other = drop.g !== it0.group_id;
    const mv = await api<{ undo?: string }>('PATCH', `/api/items/${id}`, { group_id: drop.g, index: drop.index });
    if (other) toast(_('1 item moved to {group}', { group: S.board.groups.find(g => g.id === drop!.g)?.name ?? _('the group') }), null, mv.undo);
    await reloadBoard();
  };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
document.addEventListener('dragover', e => {
  const t = e.target as HTMLElement;
  if (dragEv && t.closest?.('.cal [data-d]')) { e.preventDefault(); document.querySelectorAll('.cal .dropover').forEach(x => x.classList.remove('dropover')); t.closest('.cal [data-d]')!.classList.add('dropover'); }
});
document.addEventListener('dragend', () => { dragEv = null; document.querySelectorAll('.cal .dropover').forEach(x => x.classList.remove('dropover')); });
document.addEventListener('drop', async e => {
  const t = e.target as HTMLElement, F = S.board;
  if (!F) return;
  if (dragEv) {
    const day = t.closest?.<HTMLElement>('.cal [data-d]');
    const d = dragEv; dragEv = null;
    if (!day || !d.from) return;
    e.preventDefault();
    const shift = Math.round((Date.parse(day.dataset.d! + 'T00:00:00Z') - Date.parse(d.from + 'T00:00:00Z')) / 864e5);
    const it = F.items.find(i => i.id === d.id), c = dateCol(F, curView(F));
    if (!it || !c || !shift) return;
    const v = it.values[c.id];
    await setVal(it, c, v && typeof v === 'object' ? { from: addDaysISO(v.from, shift), to: addDaysISO(v.to ?? v.from, shift) } : addDaysISO(String(v), shift));
    return;
  }
});
document.addEventListener('dragstart', e => {
  const r = (e.target as HTMLElement).closest?.<HTMLElement>('.side [data-bid]');
  if (!r) return;
  dragB = Number(r.dataset.bid);
  e.dataTransfer?.setData('text/plain', String(dragB));
  r.classList.add('dragging');
});
document.addEventListener('dragend', () => { dragB = 0; document.querySelectorAll('.side .dragging, .side .dropover').forEach(x => x.classList.remove('dragging', 'dropover')); });
document.addEventListener('dragover', e => {
  if (!dragB) return;
  const tgt = (e.target as HTMLElement).closest?.<HTMLElement>('.side .nrow[data-fid], .side .fold[data-fid]');
  if (!tgt) return;
  e.preventDefault();
  document.querySelectorAll('.side .dropover').forEach(x => x.classList.remove('dropover'));
  tgt.classList.add('dropover');
});
document.addEventListener('drop', async e => {
  if (!dragB) return;
  const tgt = (e.target as HTMLElement).closest?.<HTMLElement>('.side .nrow[data-fid], .side .fold[data-fid]');
  if (!tgt) return;
  e.preventDefault();
  const fid = tgt.dataset.fid ? Number(tgt.dataset.fid) : null;
  const before = tgt.classList.contains('nrow') && tgt.dataset.bid && Number(tgt.dataset.bid) !== dragB ? Number(tgt.dataset.bid) : null;
  const id = dragB; dragB = 0;
  try { await api('POST', `/api/boards/${id}/move`, { folder_id: fid, before }); await reloadTree(); renderSide(); } catch (err: any) { toast(err.message); }
});

// label widths are measured with the real font: measure again once it has loaded
document.fonts.addEventListener('loadingdone', () => { const st = document.getElementById('colw'); if (st && S.board) st.textContent = colWidthCSS(S.board); });
// ---- column resize: drag the right edge of a header
document.addEventListener('pointerdown', e => {
  const h = (e.target as HTMLElement).closest<HTMLElement>('[data-rz]');
  if (!h || !S.board) return;
  e.preventDefault();
  const nk = h.dataset.rz!.endsWith('name_width') ? h.dataset.rz! : null; // the item column: its width lives in the board's meta
  const id = Number(h.dataset.rz), th = h.closest('th')!, x0 = e.clientX, w0 = th.getBoundingClientRect().width;
  const F = S.board, col = F.columns.find(c => c.id === id);
  if (!col && !nk) return;
  let w = w0;
  const style = document.getElementById('colw')!;
  const move = (ev: PointerEvent) => { w = Math.max(nk ? 160 : 60, Math.min(nk ? 900 : 600, Math.round(w0 + ev.clientX - x0))); if (w === 140) w = 141; /* 140 is stored as 'not resized' */ if (nk) F.board.meta[nk] = w; else col!.width = w; style.textContent = colWidthCSS(F); };
  const up = async () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
    document.body.classList.remove('resizing');
    if (Math.abs(w - w0) > 2) await (nk ? api('PATCH', `/api/boards/${F.board.id}`, { meta: { [nk]: w } }) : api('PATCH', `/api/columns/${id}`, { width: w })).catch(err => toast(err.message));
  };
  document.body.classList.add('resizing');
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
document.addEventListener('click', async e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
  const inPop = (e.target as HTMLElement).closest('#pop');
  if (!t) { if (!inPop) closePop(); return; }
  // second click on the opener (or its arrow) closes it
  if (!inPop && popFrom && pop().style.display === 'block' && popFrom === t) { closePop(); return; }
  const a = t.dataset.a!, F = S.board;
  const row = t.closest<HTMLElement>('tr[data-i], .kcard[data-i]');
  const it = row && F ? itemOf(Number(row.dataset.i)) : null;
  const c = t.dataset.c && F && !inPop ? colOf(Number(t.dataset.c)) : null;
  if (!inPop && !KEEP_POP.includes(a)) closePop();
  switch (a) {
    case 'menu': $('side').classList.toggle('open'); break;
    case 'sidetg': localStorage.setItem('sidec', document.body.classList.contains('sidec') ? '0' : '1'); renderSide(); break;
    case 'go': e.preventDefault(); go(t.dataset.id!); break;
    case 'gob': e.preventDefault(); go('b' + t.dataset.id); break;
    case 'logout': await api('POST', '/api/logout'); S.me = null; S.upd = null; history.replaceState(null, '', '/'); boot(); break;
    case 'ddo': { const d = DDR[+t.dataset.i!]; openPop(t, d.os.map(o => o[0] === '§' ? `<div class="pop-sec">${esc(o[1])}</div>` : `<button class="pl ${o[0] === d.val ? 'on' : ''}" data-a="ddp" data-i="${t.dataset.i}" data-v="${esc(o[0])}">${esc(o[1])}</button>`).join('')); break; }
    case 'ddp': { const d = DDR[+t.dataset.i!]; closePop(); d.val = t.dataset.v!; await d.on(t.dataset.v!); render(); break; }
    case 'bell': {
      const { notifications } = await api<{ notifications: any[] }>('GET', '/api/notifications');
      // the tagger's avatar on each notification + "Mark all as read"
      const nrow = (n: any) => { const u = S.users.find(x => x.id === n.from_user_id); return `<button class="pl nrow ${n.read ? '' : 'on'}" data-a="nopen" data-id="${n.id}" data-k="${n.kind}" data-b="${n.board_id ?? ''}" data-i="${n.item_id ?? ''}">${u ? avOne(u, 'av') : '<span class="av nbot">W</span>'}<span class="ntx">${esc(n.text)}<small>${esc(String(n.created_at ?? '').slice(0, 16))}</small></span></button>`; };
      openPop(t, `<div class="nhead"><b>${_('Notifications')}</b>${notifications.some(n => !n.read) ? `<button class="lk" data-a="nall">${_('Mark all as read')}</button>` : ''}</div>` + (notifications.length ? notifications.map(nrow).join('') : `<div class="pf">${_('No notifications yet.')}</div>`));
      pop().classList.add('npop');
      break;
    }
    case 'nall': {
      await api('POST', '/api/notifications/read-all');
      await loadNotifs();
      closePop(); render(); toast(_('All notifications marked as read'));
      break;
    }
    case 'nopen': {
      closePop();
      await api('POST', `/api/notifications/${t.dataset.id}/read`);
      await loadNotifs();
      if (t.dataset.b) { S.keep.openUpd = t.dataset.i ? { itemId: Number(t.dataset.i), boardId: Number(t.dataset.b) } : null; go('b' + t.dataset.b); } else { await loadBugCount(); render(); if (t.dataset.k === 'bug') void openBugs(); }
      break;
    }
    // ---- board header and views
    case 'view': S.view[F!.board.id] = +t.dataset.i!; S.client = false; render(); break;
    case 'vmenu': {
      const i = Number(t.dataset.i), pinned = pinIdx(F!) === i;
      PS = { vi: i };
      openPop(t, `<button class="pl" data-a="vpin" data-i="${i}">${PIN}${pinned ? _('Unpin view') : _('Pin view (opens first)')}</button><button class="pl" data-a="vren">${_('Rename')}</button>${F!.board.views.length > 1 ? `<button class="pl dng" data-a="vdel">${_('Delete view')}</button>` : ''}`);
      break;
    }
    case 'vpin': {
      closePop();
      const i = Number(t.dataset.i), pinned = pinIdx(F!) === i;
      const pin = pinned ? null : F!.board.views[i].n;
      // a pinned view moves to the far left
      let vs: View[] | undefined; if (!pinned && i > 0) { vs = [...F!.board.views]; const [x] = vs.splice(i, 1); vs.unshift(x); F!.board.views = vs; S.view[F!.board.id] = 0; }
      await api('PATCH', `/api/boards/${F!.board.id}`, { meta: { pin }, ...(vs ? { views: vs } : {}) });
      F!.board.meta = { ...(F!.board.meta ?? {}), pin };
      toast(pinned ? _('View unpinned') : _('"{n}" opens first now', { n: F!.board.views[i].n }));
      render();
      break;
    }
    case 'vren': popInput(t, _('View name'), F!.board.views[PS.vi].n, async n => {
      const wasPinned = pinIdx(F!) === PS.vi;
      const views = F!.board.views.map((v, j) => (j === PS.vi ? { ...v, n } : v));
      await api('PATCH', `/api/boards/${F!.board.id}`, { views, ...(wasPinned ? { meta: { pin: n } } : {}) }); F!.board.views = views;
      if (wasPinned) F!.board.meta = { ...(F!.board.meta ?? {}), pin: n };
      render();
    }); break;
    case 'vdel': popConfirm(t, _('Delete the view "{n}"? The items stay on the board.', { n: F!.board.views[PS.vi].n }), async () => {
      const di = PS.vi, views = F!.board.views.filter((_, j) => j !== di);
      const pi = pinIdx(F!);
      const pin = pi < 0 || pi === di ? null : F!.board.views[pi].n;
      await api('PATCH', `/api/boards/${F!.board.id}`, { views, meta: { pin } });
      F!.board.views = views; F!.board.meta = { ...(F!.board.meta ?? {}), pin };
      S.view[F!.board.id] = Math.max(0, Math.min(S.view[F!.board.id] ?? 0, views.length - 1));
      closePop(); render();
    }); break;
    case 'rsel': { const id = it!.id; if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); render(); break; }
    case 'gsel': {
      const ids = [...document.querySelectorAll<HTMLElement>(`section.grp[data-g="${t.dataset.g}"] > .tw > table > tbody > tr[data-i]`)].map(r => Number(r.dataset.i));
      const all = ids.every(i => S.sel.has(i));
      for (const i of ids) { if (all) S.sel.delete(i); else S.sel.add(i); }
      render();
      break;
    }
    case 'bsx': S.sel.clear(); render(); break;
    case 'bsgrp': openPop(t, F!.groups.map(g => `<button class="pl" data-a="bsgrpok" data-g="${g.id}">${esc(g.name)}</button>`).join('')); break;
    case 'bsbrd': openPop(t, S.tree.flatMap(w => w.boards.filter(b => b.kind === 'board' && b.level === 'edit' && b.id !== F!.board.id).map(b => `<button class="pl" data-a="bsbrdok" data-b="${b.id}">${esc(w.emoji)} ${esc(b.name)}</button>`)).join('')); break;
    case 'bsgrpok': case 'bsbrdok': case 'bsarch': case 'bsdel': {
      const ids = [...S.sel], n = ids.length;
      const run = async () => {
        closePop();
        const toks: string[] = [];
        for (const id of ids) {
          let r0: { undo?: string } | null = null;
          if (a === 'bsgrpok') r0 = await api('PATCH', `/api/items/${id}`, { group_id: Number(t.dataset.g) });
          else if (a === 'bsbrdok') r0 = await api('PATCH', `/api/items/${id}`, { board_id: Number(t.dataset.b) });
          else if (a === 'bsarch') r0 = await api('PATCH', `/api/items/${id}`, { archived: true });
          else await api('DELETE', `/api/items/${id}`);
          if (r0?.undo) toks.push(r0.undo);
        }
        S.sel.clear();
        toast(a === 'bsdel' ? _n(n, '{n} item deleted', '{n} items deleted') : a === 'bsarch' ? _n(n, '{n} item archived', '{n} items archived') : _n(n, '{n} item moved', '{n} items moved'), null, toks.length ? toks.join(',') : undefined);
        await reloadBoard();
      };
      if (a === 'bsdel') popConfirm(t, _n(n, 'Delete {n} item?', 'Delete {n} items?'), run); else await run();
      break;
    }
    case 'vadd': openPop(t, [['table', _('Main table')], ['gantt', _('Gantt')], ['cal', _('Calendar')], ['kanban', _('Kanban')], ['hub', _('Cards')]].map(([k, l]) => `<button class="pl" data-a="vnew" data-k="${k}">${l}</button>`).join('')); break;
    case 'vnew': {
      const k = t.dataset.k as View['t'];
      const dc = F!.columns.find(x => !x.is_subitem && (x.type === 'timeline' || x.type === 'date'));
      const sc = F!.columns.find(x => !x.is_subitem && x.type === 'status');
      const nv: View = { n: { table: _('Table'), gantt: _('Gantt'), cal: _('Calendar'), kanban: _('Kanban'), hub: _('Cards') }[k], t: k, ...(k === 'kanban' ? (sc ? { col: sc.title } : {}) : k !== 'table' && dc ? { col: dc.title } : {}) };
      closePop();
      await api('PATCH', `/api/boards/${F!.board.id}`, { views: [...F!.board.views, nv] });
      S.view[F!.board.id] = F!.board.views.length;
      await reloadBoard();
      break;
    }
    case 'subtg': { const k = 'sub:' + it!.id; S.col[k] = !S.col[k]; render(); break; }
    case 'tg': { const k = F!.board.id + ':' + t.dataset.g; S.col[k] = !S.col[k]; render(); break; }
    case 'new': {
      const cv = curView(F!), dc = cv.month ? F!.columns.find(x => x.title === cv.col && (x.type === 'date' || x.type === 'timeline')) : undefined;
      const d0 = cv.month ? (today().startsWith(cv.month) ? today() : cv.month + '-01') : '';
      const out = await api<{ id: number }>('POST', `/api/boards/${F!.board.id}/items`, { group_id: F!.groups[0].id, name: 'New ' + F!.board.term, values: dc ? { [dc.id]: dc.type === 'timeline' ? { from: d0, to: d0 } : d0 } : undefined });
      S.fresh[out.id] = Date.now();
      await reloadBoard();
      break;
    }
    case 'gadd': await api('POST', `/api/boards/${F!.board.id}/groups`, { name: _('New group'), color: GCOL[F!.groups.length % GCOL.length] }); await reloadBoard(); break;
    case 'gmenu': PS = { g: Number(t.dataset.g), el: t }; openPop(t, GCOL.map(col => `<button class="pl" data-a="gcol" data-col="${col}"><span class="shp" style="background:${col};border-radius:3px"></span> ${_('Group colour')}</button>`).join('') + `<button class="pl dng" data-a="gdel">${_('Delete group')}</button>`); break;
    // a small colour square next to the group name
    case 'gsq': PS = { g: Number(t.dataset.g), el: t }; openPop(t, `<div class="gpal">${GPAL.map(col => `<button class="gsw" data-a="gcol" data-col="${col}" style="background:${col}" aria-label="${_('Colour {col}', { col })}"></button>`).join('')}</div>`); break;
    case 'gcol': closePop(); await api('PATCH', `/api/groups/${PS.g}`, { color: t.dataset.col }); await reloadBoard(); break;
    case 'gdel': if (F!.groups.length < 2) { closePop(); toast(_('A board needs at least one group')); break; } popConfirm(PS.el, _('Delete this group and its items?'), async () => { await api('DELETE', `/api/groups/${PS.g}`); await reloadBoard(); }); break;
    // ---- columns. Delete / Rename / Change type
    case 'coladd': S.keep.colSub = t.dataset.sub === '1'; openPop(t, ADDABLE.map(k => `<button class="pl" data-a="colnew" data-k="${k}">${TYPE_LABEL[k]}</button>`).join('')); break;
    case 'colnew': {
      closePop();
      const k = t.dataset.k!, { id: cid } = await api<{ id: number }>('POST', `/api/boards/${F!.board.id}/columns`, { type: k, title: TYPE_LABEL[k], is_subitem: S.keep.colSub ? 1 : 0 });
      await reloadBoard();
      if (k === 'board_relation' || k === 'mirror') { PS = { c: cid, el: document.querySelector(`th[data-c="${cid}"]`) ?? t }; relSetup(k); }
      break;
    }
    case 'relset': relSetup(colOf(PS.c).type); break;
    case 'relboard': { closePop(); const cc = colOf(PS.c); const b = allBoards().find(x => x.id === Number(t.dataset.b))!; await api('PATCH', `/api/columns/${cc.id}`, { title: cc.title === TYPE_LABEL.board_relation ? b.name : cc.title, settings: { ...cc.settings, board_id: b.id, board_key: undefined } }); await reloadBoard(); break; }
    case 'mirrel': {
      const cc = colOf(PS.c), rel = colOf(Number(t.dataset.r)), tb = relTarget(rel);
      if (!tb) { toast(_('Connect that column to a board first')); break; }
      const TF = await api<Full>('GET', `/api/boards/${tb}/full`);
      PS.rel = rel.id;
      openPop(PS.el, `<div class="pop-sec">${_('Show which column')}</div>` + TF.columns.filter(x => !x.is_subitem && !['button', 'board_relation', 'mirror', 'dependency'].includes(x.type)).map(x => `<button class="pl ${cc.settings.col === x.title ? 'on' : ''}" data-a="mircol" data-k="${esc(x.title)}">${esc(x.title)}</button>`).join(''));
      break;
    }
    case 'mircol': { closePop(); const cc = colOf(PS.c); await api('PATCH', `/api/columns/${cc.id}`, { title: cc.title === TYPE_LABEL.mirror ? t.dataset.k : cc.title, settings: { ...cc.settings, rel: PS.rel, col: t.dataset.k } }); await reloadBoard(); break; }
    case 'rel': {
      const tb = c!.type === 'dependency' ? F!.board.id : relTarget(c!);
      if (!tb) { toast(_('Choose the board to connect in the column menu first')); break; }
      const { items } = await api<{ items: { id: number; name: string }[] }>('GET', `/api/boards/${tb}/names`);
      PS = { i: it!.id, c: c!.id, rel: items.filter(x => x.id !== it!.id) };
      relPop(t, '');
      break;
    }
    case 'relpick': {
      const cur: number[] = itemOf(PS.i).values[PS.c] || [], x = Number(t.dataset.v);
      await setVal(itemOf(PS.i), colOf(PS.c), cur.includes(x) ? cur.filter(y => y !== x) : [...cur, x]);
      relPop(document.querySelector(`tr[data-i="${PS.i}"] [data-c="${PS.c}"]`) ?? t, val('relq'));
      break;
    }
    case 'colm': PS = { c: c!.id, el: t }; openPop(t, `<button class="pl" data-a="colren">${_('Rename')}</button><button class="pl" data-a="colcolor">${_('Column colour')}</button>${c!.type === 'date' || c!.type === 'timeline' || c!.type === 'creation_log' ? `<button class="pl" data-a="colnomw">${c!.settings.no_mywork ? '✓ ' : ''}${_('Don\'t show in My Schedule / My Work')}</button>` : ''}<button class="pl" data-a="coltype">${_('Change type')}</button>${c!.type === 'board_relation' ? `<button class="pl" data-a="relset">${_('Connect to board')}</button>` : ''}${c!.type === 'mirror' ? `<button class="pl" data-a="relset">${_('Mirror settings')}</button>` : ''}${c!.type === 'status' || c!.type === 'dropdown' ? `<button class="pl" data-a="collab">${_('Edit labels')}</button>` : ''}${c!.type === 'formula' ? `<button class="pl" data-a="colf">${_('Edit formula')}</button>` : ''}<button class="pl dng" data-a="coldel">${_('Delete')}</button>`); break;
    case 'colnomw': { closePop(); const cc = colOf(PS.c); const settings = { ...cc.settings }; if (settings.no_mywork) delete settings.no_mywork; else settings.no_mywork = 1; await api('PATCH', `/api/columns/${cc.id}`, { settings }); toast(settings.no_mywork ? _('"{title}" no longer shows in My Schedule / My Work', { title: cc.title }) : _('"{title}" shows in My Schedule / My Work', { title: cc.title })); await reloadBoard(); break; }
    case 'colcolor': openPop(PS.el, `<div class="pop-sec">${_('Column colour')}</div><div class="gpal">${GPAL.map(col => `<button class="gsw" data-a="colcolok" data-col="${col}" style="background:${col}" aria-label="${_('Colour {col}', { col })}"></button>`).join('')}</div><button class="pl" data-a="colcolok" data-col="">${_('No colour')}</button>`); break;
    case 'colcolok': { closePop(); const cc = colOf(PS.c); const settings = { ...cc.settings }; if (t.dataset.col) settings.color = t.dataset.col; else delete settings.color; await api('PATCH', `/api/columns/${cc.id}`, { settings }); await reloadBoard(); break; }
    case 'colren': { const cc = colOf(PS.c); popInput(PS.el, _('Column name'), cc.title, async v => { if (v.trim()) { await api('PATCH', `/api/columns/${cc.id}`, { title: v.trim() }); await reloadBoard(); } }); break; }
    case 'coltype': { const cc = colOf(PS.c); openPop(PS.el, `<div class="pop-sec">${_('Change type to')}</div>` + ADDABLE.filter(k => k !== cc.type).map(k => `<button class="pl" data-a="coltypeok" data-k="${k}">${TYPE_LABEL[k]}</button>`).join('')); break; }
    case 'coltypeok': closePop(); await api('PATCH', `/api/columns/${PS.c}`, { type: t.dataset.k }); toast(_('Column type changed')); await reloadBoard(); break;
    case 'colf': { const cc = colOf(PS.c); popInput(PS.el, _('Formula: {Column} + - * / ROUND()'), cc.settings.formula ?? '', async v => { await api('PATCH', `/api/columns/${cc.id}`, { settings: { ...cc.settings, formula: v } }); await reloadBoard(); }); break; }
    case 'collab': { const cc = colOf(PS.c); const key = cc.type === 'status' ? 'labels' : 'options'; popInput(PS.el, _('Labels, comma separated'), (cc.settings[key] ?? []).map((l: any) => l.label).join(', '), v => saveLabels(cc, v.split(',').map(x => x.trim()).filter(Boolean))); break; }
    case 'coldel': { const cc = colOf(PS.c); popConfirm(PS.el, `Delete the column "${cc.title}"?`, async () => { await api('DELETE', `/api/columns/${cc.id}`); await reloadBoard(); }); break; }
    // ---- items
    case 'imenu': PS = { i: it!.id }; openPop(t, `<button class="pl" data-a="imoveg">${_('Move to group…')}</button><button class="pl" data-a="imoveb">${_('Move to board…')}</button><button class="pl dng" data-a="idel">${_('Delete item')}</button>`); break;
    // Move to group / board pickers with a search on top; boards grouped by workspace, recent first
    case 'imoveg': pop().innerHTML = `<input type="text" id="lsq" class="lsq" placeholder="${_('Search groups')}" aria-label="${_('Search groups')}" autocomplete="off">` + F!.groups.filter(g => g.id !== itemOf(PS.i).group_id).map(g => `<button class="pl" data-a="imove" data-g="${g.id}" data-n="${esc(g.name.toLowerCase())}"><span class="gdot" style="background:${esc(g.color)}"></span>${esc(g.name)}</button>`).join(''); focusLsq(); break;
    case 'imove': { closePop(); const gid = Number(t.dataset.g); const mv = await api<{ undo?: string }>('PATCH', `/api/items/${PS.i}`, { group_id: gid }); toast(_('1 item moved to {group}', { group: F!.groups.find(g => g.id === gid)?.name ?? _('the group') }), null, mv.undo); await reloadBoard(); break; }
    case 'imoveb': {
      const recent: number[] = JSON.parse(localStorage.getItem('recentMove') || '[]');
      const ok = (b: any) => b.kind === 'board' && b.level === 'edit' && b.id !== F!.board.id;
      const btn = (w: any, b: any) => `<button class="pl" data-a="imovebok" data-b="${b.id}" data-n="${esc(b.name.toLowerCase())}">${esc(b.name)}</button>`;
      const rec = recent.map(id => S.tree.flatMap(w => w.boards.filter(ok).map(b => [w, b] as const)).find(([, b]) => b.id === id)).filter(Boolean) as any[];
      pop().innerHTML = `<input type="text" id="lsq" class="lsq" placeholder="${_('Search boards')}" aria-label="${_('Search boards')}" autocomplete="off">`
        + (rec.length ? `<div class="pop-sec">${_('Recent')}</div>` + rec.map(([w, b]) => btn(w, b)).join('') : '')
        + S.tree.map(w => { const bs = w.boards.filter(ok); return bs.length ? `<div class="pop-sec">${esc(w.emoji)} ${esc(w.name)}</div>` + bs.map(b => btn(w, b)).join('') : ''; }).join('');
      focusLsq();
      break;
    }
    case 'imovebok': { closePop(); const tb = Number(t.dataset.b); localStorage.setItem('recentMove', JSON.stringify([tb, ...JSON.parse(localStorage.getItem('recentMove') || '[]').filter((x: number) => x !== tb)].slice(0, 5))); const mv = await api<{ undo?: string }>('PATCH', `/api/items/${PS.i}`, { board_id: tb }); toast(_('1 item moved to {group}', { group: allBoards().find(b => b.id === tb)?.name ?? _('the board') }), { label: _('Go to board'), go: 'b' + tb }, mv.undo); await reloadBoard(); break; }
    case 'undo': { try { for (const tk of String(t.dataset.tok).split(',').reverse()) await api('POST', `/api/undo/${tk}`); $('toast').style.display = 'none'; toast(_('Undone')); await reloadBoard(); } catch (err: any) { toast(err.message); } break; }
    case 'toastx': $('toast').style.display = 'none'; break;
    case 'idel': closePop(); await api('DELETE', `/api/items/${PS.i}`); await reloadBoard(); break;
    case 'st':
      PS = { i: it!.id, c: c!.id };
      openPop(t, labelPicker(c!, it!)); focusLsq();
      break;
    case 'labadd': { const v = val('newlab').trim(); if (!v) break; const cc = colOf(PS.c); closePop(); await saveLabels(cc, [...(cc.settings[cc.type === 'status' ? 'labels' : 'options'] ?? []).map((l: any) => l.label), v]); break; }
    case 'pp': PS = { i: it!.id, c: c!.id, multi: 1 }; openPop(t, S.users.filter(u => u.active !== 0).map(u => `<button class="pl ${(it!.values[c!.id] || []).includes(u.id) ? 'on' : ''}" data-a="pick" data-v="${u.id}">${avOne(u)} ${esc(u.name)}</button>`).join('')); break;
    case 'dd': PS = { i: it!.id, c: c!.id, multi: 1 }; openPop(t, labelPicker(c!, it!)); focusLsq(); break;
    case 'labedit': pop().innerHTML = labelEditor(colOf(PS.c)); pop().classList.add('lwide'); break;
    case 'lemore': { const d = t.parentElement!.querySelector<HTMLElement>('.ldel'); if (d) d.hidden = !d.hidden; break; }
    case 'calz': { const z = Math.min(2.5, Math.max(0.75, calZoom() + Number(t.dataset.d))); setCalZoom(z, true); break; }
    case 'lecancel': closePop(); if (NU.done) { NU.done = undefined; await render(); } break;
    case 'lcolp': {
      const rowEl = t.closest('.lerow')!;
      const open = rowEl.nextElementSibling?.classList.contains('lpal');
      pop().querySelectorAll('.lpal').forEach(x => x.remove());
      if (!open) rowEl.insertAdjacentHTML('afterend', `<div class="gpal lpal">${GPAL.map(col => `<button class="gsw" data-a="lcolset" data-col="${col}" style="background:${col}" aria-label="${_('Colour {col}', { col })}"></button>`).join('')}</div>`);
      break;
    }
    case 'lcolset': { const rowEl = t.closest('.lpal')!.previousElementSibling as HTMLElement; const b = rowEl.querySelector('.lcol') as HTMLElement; b.dataset.col = t.dataset.col!; b.style.background = t.dataset.col!; t.closest('.lpal')!.remove(); break; }
    case 'lenew': {
      const cc = colOf(PS.c), n = pop().querySelectorAll('.lerow:not(.ldef)').length;
      const html = leRow(cc.type === 'status', { id: '', label: '', color: LCOL[n % LCOL.length] });
      const def = pop().querySelector('.ldef');
      if (def) def.insertAdjacentHTML('beforebegin', html); else document.getElementById('ledit')!.insertAdjacentHTML('beforeend', html);
      const ins = pop().querySelectorAll<HTMLInputElement>('.lerow:not(.ldef) .lein'); ins[ins.length - 1].focus();
      break;
    }
    case 'leapply': {
      const cc = colOf(PS.c), key = cc.type === 'status' ? 'labels' : 'options';
      const old: any[] = cc.settings[key] ?? [];
      let next = Math.max(-1, ...old.map(l => l.id)) + 1;
      const out: any[] = [];
      pop().querySelectorAll<HTMLElement>('.lerow:not(.ldef)').forEach(r => {
        const name = (r.querySelector('.lein') as HTMLInputElement).value.trim(), id = r.dataset.id === '' ? null : Number(r.dataset.id);
        const was = id == null ? null : old.find(l => l.id === id);
        if (!name && !was) return;
        const color = (r.querySelector('.lcol') as HTMLElement | null)?.dataset.col;
        out.push({ ...(was ?? {}), id: was ? was.id : next++, label: name || was.label, ...(color ? { color } : {}) });
      });
      closePop();
      await api('PATCH', `/api/columns/${cc.id}`, { settings: { ...cc.settings, [key]: out } });
      await reloadBoard();
      break;
    }
    case 'labnew': {
      const v = val('lsq').trim(); if (!v) break;
      const cc = colOf(PS.c), key = cc.type === 'status' ? 'labels' : 'options', iid = PS.i;
      closePop();
      await saveLabels(cc, [...(cc.settings[key] ?? []).map((l: any) => l.label), v]);
      const c2 = colOf(cc.id), nl = (c2.settings[key] ?? []).find((l: any) => l.label === v), ii = itemOf(iid);
      if (nl && ii) await setVal(ii, c2, key === 'labels' ? nl.id : [...(ii.values[c2.id] || []), nl.id]);
      break;
    }
    case 'labdel': {
      const cc = colOf(PS.c), key = cc.type === 'status' ? 'labels' : 'options', id = Number(t.dataset.v);
      const l = (cc.settings[key] ?? []).find((x: any) => x.id === id);
      const used = S.board!.items.filter(i => { const v = i.values[cc.id]; return Array.isArray(v) ? v.includes(id) : v === id; }).length;
      popConfirm(t, `${_('Delete label "{label}"?', { label: l?.label ?? '' })}3`, async () => {
        for (const i of S.board!.items) { const v = i.values[cc.id]; if (Array.isArray(v) ? v.includes(id) : v === id) await api('PUT', `/api/items/${i.id}/values/${cc.id}`, { value: Array.isArray(v) ? v.filter((x: number) => x !== id) : null }); }
        await api('PATCH', `/api/columns/${cc.id}`, { settings: { ...cc.settings, [key]: (cc.settings[key] ?? []).filter((x: any) => x.id !== id) } });
        await reloadBoard();
      }, _('Delete'));
      break;
    }
    case 'pick': {
      const v = t.dataset.v === '' ? null : Number(t.dataset.v);
      const ii = itemOf(PS.i), cc = colOf(PS.c);
      closePop();
      if (PS.multi) { const arr = [...(ii.values[cc.id] || [])]; const k = arr.indexOf(v); if (k >= 0) arr.splice(k, 1); else arr.push(v); await setVal(ii, cc, arr); }
      else await setVal(ii, cc, v);
      break;
    }
    case 'ck': await setVal(it!, c!, !it!.values[c!.id]); break;
    case 'rate': await setVal(it!, c!, Number(t.dataset.n) === it!.values[c!.id] ? null : Number(t.dataset.n)); break;
    case 'tags': popInput(t, _('Tags, separated by commas'), (it!.values[c!.id] || []).join(', '), v => setVal(it!, c!, v.trim() ? v.split(',').map(x => x.trim()).filter(Boolean) : null), 'brand, 2d, urgent'); break;
    case 'hour': popInput(t, _('Hour (HH:MM)'), it!.values[c!.id] ?? '', v => setVal(it!, c!, v.trim() || null), '14:30'); break;
    case 'dt': openCal(t, it!.values[c!.id], false, v => setVal(it!, c!, v)); break;
    case 'tl': openCal(t, it!.values[c!.id], true, v => setVal(it!, c!, v ? { from: v[0], to: v[1] } : null)); break;
    case 'dpm': { const d = new Date(DP.y, DP.m + Number(t.dataset.d), 1); DP.y = d.getFullYear(); DP.m = d.getMonth(); drawCal(); break; }
    case 'dpd': { const ds = t.dataset.d!; if (!DP.range) { closePop(); DP.cb(ds); } else if (!DP.first) { DP.first = ds; drawCal(); } else { closePop(); DP.cb([DP.first, ds].sort()); } break; }
    case 'dptoday': { const td = today(); closePop(); DP.cb(DP.range ? [td, td] : td); break; }
    case 'dpc': closePop(); DP.cb(null); break;
    case 'lnk': popInput(t, _('Link'), it!.values[c!.id]?.url ?? '', v => setVal(it!, c!, v.trim() ? { url: v.trim(), text: '' } : null), 'https://'); break;
    case 'file': popInput(t, _('File link (Drive, Dropbox…)'), '', v => { if (v.trim()) setVal(it!, c!, [...(it!.values[c!.id] || []), { url: v.trim(), name: v.trim().split('/').filter(Boolean).pop() || 'file' }]); }, 'https://'); break;
    case 'btn':
      try { const out = await api<{ done: string[]; to?: { id: number; name: string }; undo?: string }>('POST', `/api/items/${it!.id}/button/${c!.id}`); autoToast(out, out.undo); await reloadBoard(); }
      catch (err: any) { toast(err.message); }
      break;
    // ---- filters, saved on the view
    // Filter opens the Advanced filters panel; the ▾ keeps the quick filters (column chips) and saved filter views
    case 'fadd': { S.keep.afCal = null; const v0 = curView(F!); S.keep.af = { rows: toRows(v0.filters ?? []), mode: v0.fmode ?? 'and' }; if (!S.keep.af.rows.length) S.keep.af.rows = [{}]; afOpen(t); break; }
    case 'afadd': afRows(t.dataset.p)!.push({}); afDraw(); break;
    case 'afcal': {
      const path = String(t.dataset.p).split('.').map(Number), k = t.dataset.k!;
      const r: AfRow = path.length > 1 ? S.keep.af.rows[path[0]].rows[path[1]] : S.keep.af.rows[path[0]];
      const base = String((r as any)[k] || (k === 'val2' ? r.val : '') || today());
      S.keep.afCal = S.keep.afCal?.p === t.dataset.p && S.keep.afCal?.k === k ? null : { p: t.dataset.p, k, y: +base.slice(0, 4), m: +base.slice(5, 7) - 1 };
      afDraw(); break;
    }
    case 'afcalm': { const c0 = S.keep.afCal; c0.m += Number(t.dataset.d); if (c0.m < 0) { c0.m = 11; c0.y--; } if (c0.m > 11) { c0.m = 0; c0.y++; } afDraw(); break; }
    case 'afday': {
      const c0 = S.keep.afCal, path = String(c0.p).split('.').map(Number);
      const r: AfRow = path.length > 1 ? S.keep.af.rows[path[0]].rows[path[1]] : S.keep.af.rows[path[0]];
      (r as any)[c0.k] = t.dataset.d;
      S.keep.afCal = null;
      await afApply(); break;
    }
    case 'afgrp': S.keep.af.rows.push({ g: 1, mode: 'and', rows: [{}] }); afDraw(); break;
    case 'afdel': { const path = String(t.dataset.p).split('.').map(Number); const list = path.length > 1 ? S.keep.af.rows[path[0]].rows : S.keep.af.rows; list.splice(path[path.length - 1], 1); if (!S.keep.af.rows.length) S.keep.af.rows.push({}); await afApply(); break; }
    case 'afclear': S.keep.af = { rows: [{}], mode: 'and' }; await afApply(); break;
    case 'afsave': await afApply(); closePop(); toast(_('Filters saved to this view')); break;
    case 'afquick': { const b0 = document.querySelector('[data-a=fquick]'); if (b0) { closePop(); (b0 as HTMLElement).click(); } break; }
    case 'newmenu': openPop(t, `<button class="pl" data-a="new">${_('New {term}', { term: esc(F!.board.term) })}</button><button class="pl" data-a="gadd">${_('New group of {term}s', { term: esc(F!.board.term) })}</button>`); break;
    case 'vsort': { const v0 = curView(F!); openPop(t, `<div class="pop-sec">${_('Sort by')}</div>` + F!.columns.filter(x => !x.is_subitem && !['button', 'file'].includes(x.type)).map(x => `<div class="srow"><span>${esc(x.title)}</span><button class="cb ${v0.sort?.col === x.id && v0.sort.dir === 'asc' ? 'on' : ''}" data-a="vsortok" data-c="${x.id}" data-d="asc">A → Z</button><button class="cb ${v0.sort?.col === x.id && v0.sort.dir === 'desc' ? 'on' : ''}" data-a="vsortok" data-c="${x.id}" data-d="desc">Z → A</button></div>`).join('') + (v0.sort ? `<button class="pl" data-a="vsortok" data-c="">✕ ${_('Clear sort')}</button>` : '')); break; }
    case 'binfo': {
      openPop(t, boardInfoHTML(F!));
      pop().classList.add('bdpop');
      placePop();
      const d = pop().querySelector<HTMLElement>('[data-f=bdesc]')!;
      pop().querySelector<HTMLElement>('.bmore')!.hidden = d.scrollHeight <= d.clientHeight + 1;
      break;
    }
    case 'bmore': { const all = pop().querySelector('.bdin')!.classList.toggle('all'); t.textContent = all ? _('See less') : _('See more'); break; }
    case 'vgroup': { const v0 = curView(F!); openPop(t, `<div class="pop-sec">${_('Group by')}</div>` + groupByCols(F!).map(x => `<button class="pl lopt ${v0.groupBy === x.id ? 'on' : ''}" data-a="vgroupok" data-c="${x.id}">${v0.groupBy === x.id ? '<b class="lck">✓</b>' : ''}${esc(x.title)}</button>`).join('') + `<button class="pl" data-a="vgroupok" data-c="">${_('Board groups (no grouping)')}</button>`); break; }
    case 'vgroupok': closePop(); await saveView({ groupBy: t.dataset.c ? Number(t.dataset.c) : undefined }); break;
    case 'umenu': {
      const u = UL.find(x => x.id === Number(t.dataset.u))!;
      openPop(t, `<button class="pl" data-a="uedit" data-u="${u.id}">${_('Edit name and email')}</button><button class="pl" data-a="pwreset" data-u="${u.id}">${_('Reset password')}</button><button class="pl" data-a="go" data-id="pg-perms">${_('Rules')}</button>`
        + (u.active ? `<button class="pl" data-a="udeact" data-u="${u.id}">${_('Deactivate')}</button>` : `<button class="pl" data-a="ureact" data-u="${u.id}">${_('Reactivate')}</button>`)
        + `<button class="pl danger" data-a="udel" data-u="${u.id}">${_('Delete')}</button>`);
      break;
    }
    case 'uedit': {
      const u = UL.find(x => x.id === Number(t.dataset.u))!;
      openPop(t, `<div class="wsmodal uedm" data-u="${u.id}"><button class="wsmx" data-a="lecancel" aria-label="${_('Close')}">✕</button><h2>${_('Edit {name}', { name: esc(u.name) })}</h2>
        <label class="lbl" for="ue-name">${_('Name')}</label><input type="text" id="ue-name" value="${esc(u.name)}">
        <label class="lbl" for="ue-email">${_('Email')}</label><input type="email" id="ue-email" value="${esc(u.email ?? '')}">
        <div class="wsmf"><button class="btn g" data-a="lecancel">${_('Cancel')}</button><button class="btn" data-a="ueditok" data-u="${u.id}">${_('Save')}</button></div></div>`);
      pop().classList.add('pmodal');
      setTimeout(() => (document.getElementById('ue-name') as HTMLInputElement | null)?.focus());
      break;
    }
    case 'ueditok': {
      const name = (document.getElementById('ue-name') as HTMLInputElement).value.trim(), email = (document.getElementById('ue-email') as HTMLInputElement).value.trim();
      if (!name) { toast(_('Write a name')); break; }
      try { await api('PATCH', `/api/users/${t.dataset.u}`, { name, email }); } catch (err: any) { toast(err.message); break; }
      closePop(); await refreshUsers(); toast(_('Saved')); render();
      break;
    }
    case 'udeact': {
      const u = UL.find(x => x.id === Number(t.dataset.u))!;
      popConfirm(t, _('Deactivate {name}? They can no longer log in and disappear from people pickers, mentions, filters, and person buttons. Their history stays.', { name: u.name }), async () => {
        try { await api('PATCH', `/api/users/${u.id}`, { active: false }); await refreshUsers(); toast(_('{name} is deactivated', { name: u.name })); render(); } catch (err: any) { toast(err.message); }
      }, _('Deactivate'));
      break;
    }
    case 'ureact': closePop(); await api('PATCH', `/api/users/${t.dataset.u}`, { active: true }); await refreshUsers(); toast(_('Reactivated')); render(); break;
    case 'udel': {
      const u = UL.find(x => x.id === Number(t.dataset.u))!;
      popConfirm(t, _('Delete {name} for good? This cannot be undone.', { name: u.name }), async () => {
        try { await api('DELETE', `/api/users/${u.id}`); await refreshUsers(); toast(_('{name} is deleted', { name: u.name })); render(); }
        catch (err: any) { toast(err.message); }
      }, _('Delete'));
      break;
    }
    case 'vsortok': closePop(); await saveView({ sort: t.dataset.c ? { col: Number(t.dataset.c), dir: t.dataset.d as 'asc' | 'desc' } : undefined }); break;
    case 'vhide': { const v0 = curView(F!); openPop(t, `<div class="pop-sec">${_('Show columns')}</div>` + F!.columns.filter(x => !x.is_subitem).map(x => `<label class="pl hrow"><input type="checkbox" data-hide="${x.id}" ${(v0.hide ?? []).includes(x.id) ? '' : 'checked'}> ${esc(x.title)}</label>`).join('')); break; }
    case 'fquick': openPop(t, (F!.board.views.some(x => (x.filters ?? []).length) ? `<div class="pop-sec">${_('Saved filter views')}</div>` + F!.board.views.map((x, i) => (x.filters ?? []).length ? `<button class="pl" data-a="vtab" data-i="${i}">${esc(x.n)}</button>` : '').join('') : '') + `<div class="pop-sec">${_('Filter by column')}</div>` + F!.columns.filter(x => !x.is_subitem && !['button', 'formula', 'board_relation'].includes(x.type)).map(x => `<button class="pl" data-a="fcol" data-fc="${x.id}">${esc(x.title)}</button>`).join('') + `<button class="pl afl" data-a="fadd">${_('Advanced filters')}</button>`); break;
    case 'fcol': {
      const cc = colOf(Number(t.dataset.fc));
      PS = { fc: cc.id };
      const opts: [string, string][] = cc.type === 'status' ? (cc.settings.labels ?? []).map((l: any) => [String(l.id), l.label])
        : cc.type === 'dropdown' ? (cc.settings.options ?? []).map((o: any) => [String(o.id), o.label])
        : cc.type === 'people' ? S.users.filter(u => u.active !== 0).map(u => [String(u.id), u.name]) : [];
      // conditions per column type
      const b = (op: string, l: string) => `<button class="pl" data-a="fok" data-op="${op}">${l}</button>`;
      const inp = (type: string, ops: [string, string][]) => `<div class="fcond"><input type="${type}" id="fval" aria-label="${_('Value')}" ${type === 'number' ? 'step="any"' : ''}>${ops.map(([op, l]) => `<button class="cb" data-a="fok" data-op="${op}" data-in="1">${l}</button>`).join('')}</div>`;
      let body = '';
      if (opts.length) body = `<input type="text" id="lsq" class="lsq" placeholder="${_('Search')}" aria-label="${_('Search values')}" autocomplete="off">` + opts.map(([v, l]) => `<button class="pl" data-a="fok" data-op="is" data-v="${v}" data-n="${esc(l.toLowerCase())}">${_('is {l}', { l: esc(l) })}</button>`).join('') + opts.map(([v, l]) => `<button class="pl" data-a="fok" data-op="is_not" data-v="${v}" data-n="${esc(l.toLowerCase())}">${_('is not {l}', { l: esc(l) })}</button>`).join('');
      else if (['numbers', 'formula', 'rating', 'mirror'].includes(cc.type)) body = inp('number', [['eq', '='], ['neq', '≠'], ['gt', '>'], ['lt', '<']]);
      else if (['date', 'timeline', 'week'].includes(cc.type)) body = b('today', _('is today')) + b('this_week', _('is this week')) + b('overdue', _('is overdue'))
        + ['before', 'after', 'between'].map(op => `<button class="pl" data-a="fcal" data-op="${op}">${_('is {op}…', { op })}</button>`).join('');
      else if (cc.type === 'checkbox') body = b('checked', 'is checked') + b('unchecked', 'is not checked');
      else body = inp('text', [['contains', _('contains')], ['not_contains', _('does not contain')]]);
      pop().innerHTML = `<div class="pop-sec">${esc(cc.title)}</div>` + body + (cc.type === 'checkbox' ? '' : b('empty', _('is empty')) + b('not_empty', _('is not empty')));
      setTimeout(() => (document.getElementById('fval') as HTMLInputElement | null)?.focus());
      break;
    }
    case 'fcal': {
      const op = t.dataset.op as Filter['op'], fc = PS.fc;
      openCal(null, null, op === 'between', async v => { if (!v) return; await saveFilters([...(curView(S.board!).filters ?? []), { col: fc, op, val: op === 'between' ? `${v[0]}|${v[1]}` : v }]); });
      break;
    }
    case 'fok': {
      const op = t.dataset.op as Filter['op'];
      if (op === 'between') {
        const fa = val('fva'), fb = val('fvb');
        if (!fa || !fb) { toast(_('Choose both dates first')); break; }
        closePop();
        await saveFilters([...(curView(F!).filters ?? []), { col: PS.fc, op, val: fa <= fb ? `${fa}|${fb}` : `${fb}|${fa}` }]);
        break;
      }
      const raw = val('fval').trim();
      if (t.dataset.in && !raw) { toast(_('Type a value first')); break; }
      const fv = t.dataset.in ? (['eq', 'neq', 'gt', 'lt'].includes(op) ? Number(raw) : raw) : t.dataset.v != null ? Number(t.dataset.v) : undefined;
      closePop();
      await saveFilters([...(curView(F!).filters ?? []), { col: PS.fc, op, val: fv }]);
      break;
    }
    case 'fmode': { const F0 = S.board!, vi = viewIdx(F0); const cur = F0.board.views[vi]; await saveFilters(cur.filters ?? [], cur.fmode === 'or' ? 'and' : 'or'); break; }
    // any filter can become its own view tab (then pin / rename it from the tab's ⋯)
    case 'fsave': {
      const F0 = S.board!, cur = curView(F0);
      popInput(t, _('Name of the new view'), cur.n + ' (filtered)', async v => {
        if (!v.trim()) return;
        const nv = { ...cur, n: v.trim(), filters: [...(cur.filters ?? [])] };
        const views = [...F0.board.views, nv];
        await api('PATCH', `/api/boards/${F0.board.id}`, { views });
        F0.board.views = views;
        // the original view keeps no filter
        await saveFilters([]);
        S.view[F0.board.id] = views.length - 1;
        toast(_('View "{v}" saved', { v: v.trim() }));
        render();
      });
      break;
    }
    // Projects "Create a new month": a month view named in English from today, pinned and leftmost
    case 'v2': {
      const out = await api<{ name: string }>('POST', `/api/items/${it!.id}/version`, {});
      toast(_('Added "{name}" and a Client Review', { name: out.name }));
      await reloadBoard();
      break;
    }
    case 'wssw': {
      openPop(t, wsPanel());
      const p = pop(), r = t.getBoundingClientRect();
      p.classList.add('wspop'); p.style.width = Math.max(r.width, 240) + 'px'; p.style.left = r.left + 'px'; p.style.top = r.bottom + 4 + 'px';
      focusLsq();
      break;
    }
    case 'wsdel': {
      const w0 = S.tree.find(x => x.id === Number(t.dataset.id))!;
      popConfirm(t, _('Delete the workspace "{name}"? This cannot be undone.', { name: w0.name }), async () => {
        try { await api('DELETE', `/api/workspaces/${w0.id}`); await reloadTree(); if (S.ws === w0.key) S.ws = S.tree[0]?.key ?? ''; toast(_('Workspace "{name}" deleted', { name: w0.name })); render(); } catch (err: any) { toast(err.message); }
      }, _('Delete'));
      break;
    }
    case 'wscolset': {
      const id = Number(t.closest<HTMLElement>('[data-wsid]')!.dataset.wsid);
      await api('PATCH', `/api/workspaces/${id}`, { color: t.dataset.col }); await reloadTree(); render(); break;
    }
    case 'wsemopick': { const w0 = S.tree.find(x => x.id === Number(t.dataset.id))!; openPop(t, emojiGrid('wsemoset', w0.emoji ?? '', `data-id="${w0.id}"`)); break; }
    case 'wsemoset': { closePop(); await api('PATCH', `/api/workspaces/${t.dataset.id}`, { emoji: t.dataset.e ?? '' }); await reloadTree(); toast(_('Saved')); render(); break; }
    case 'wspin': {
      const k = t.dataset.k!, pins = wsPins();
      localStorage.setItem('wspins', JSON.stringify(pins.includes(k) ? pins.filter(x => x !== k) : [...pins, k]));
      const q = val('lsq'); pop().innerHTML = wsPanel(); const i = document.getElementById('lsq') as HTMLInputElement; i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus();
      break;
    }
    case 'wsall': closePop(); go('pg-wsall'); break;
    case 'sbqtg': S.keep.sbqOn = !(S.keep.sbqOn || S.keep.sbq); if (!S.keep.sbqOn) { S.keep.sbq = ''; sideFilter(''); } renderSide(); if (S.keep.sbqOn) (document.getElementById('sbq') as HTMLInputElement | null)?.focus(); break;
    case 'wsmenu': openPop(t, `<button class="pl" data-a="wsall">${GRID}${_('Browse all workspaces')}</button>${isAdmin() ? `<button class="pl" data-a="wsadd">${PLUS}${_('Add workspace')}</button>` : ''}<button class="pl" data-a="sidetg">${_('« Collapse the sidebar')}</button>`); break;
    case 'wsplus': openPop(t, `<div class="pop-sec">${_('Add to {name}', { name: esc(S.tree.find(x => x.key === S.ws)?.name ?? '') })}</div>${S.ws === 'projects' ? `<button class="pl" data-a="cproj">${_('▣ New project')}</button>` : ''}<button class="pl" data-a="badd">${_('▤ New board')}</button>${S.ws === 'marketing' ? `<button class="pl" data-a="cmkt">${_('▧ Board from a template')}</button>` : ''}`); break;
    case 'wsgo': { closePop(); const k = t.dataset.k!; S.ws = k; if (k === 'admin') { go('pg-users'); break; } const w0 = S.tree.find(x => x.key === k)!; const f = firstBoard(w0); if (f) go(f); else render(); break; }
    case 'wsadd': {
      S.keep.wsn = { col: TINTS[0], emo: '' };
      openPop(t, `<div class="wsmodal"><button class="wsmx" data-a="lecancel" aria-label="${_('Close')}">✕</button><h2>${_('Add new workspace')}</h2>
        <button class="wsprev" data-a="wsicon" id="wsprev" style="background:${TINTS[0]};color:#111" aria-label="${_('Change the icon colour or pick an emoji')}">N</button>
        <div class="wsicp" id="wsicp" hidden><div class="gpal">${TINTS.map((col, i) => `<button class="gsw ${i === 0 ? 'on' : ''}" data-a="wscol" data-col="${col}" style="background:${col}" aria-label="${_('Colour {col}', { col })}"></button>`).join('')}</div>
          <input type="hidden" id="wse" value="">${emojiGrid('wsemo', '')}</div>
        <label class="lbl" for="wsn">${_('Workspace name')}</label><input type="text" id="wsn" value="New Workspace">
        <div class="lbl">${_('Privacy')}</div><div class="wspriv"><label><input type="radio" name="wspv" value="open" checked> ${_('Open')}</label><label><input type="radio" name="wspv" value="closed"> ${_('Closed')}</label></div>
        <small class="desc" id="wspvh">${_('Every team member in the account can join')}</small>
        <div class="wsmf"><button class="lnkb" data-a="lecancel">${_('Cancel')}</button><button class="btn" data-a="wsaddok">${_('Add workspace')}</button></div></div>`);
      pop().classList.add('pmodal');
      setTimeout(() => { const i = document.getElementById('wsn') as HTMLInputElement | null; i?.focus(); i?.select(); });
      break;
    }
    // Browse all workspaces: ⋯ Edit / Delete
    case 'wscmenu': openPop(t, `<button class="pl" data-a="wsedit" data-id="${t.dataset.id}">${_('✎ Edit workspace')}</button><button class="pl dng" data-a="wsdel" data-id="${t.dataset.id}">${_('🗑 Delete workspace')}</button>`); break;
    case 'wsedit': {
      const w0 = S.tree.find(x => x.id === Number(t.dataset.id))! as any, tint = wsTint(w0), pv = w0.privacy ?? 'closed';
      openPop(t, `<div class="wsmodal" data-wsid="${w0.id}"><button class="wsmx" data-a="lecancel" aria-label="${_('Close')}">✕</button><h2>${_('Edit workspace')}</h2>
        <button class="wsprev ${w0.emoji ? 'emo' : ''}" data-a="wsicon" id="wsprev" style="background:${tint};color:#111" aria-label="${_('Change the icon colour or pick an emoji')}">${esc(w0.emoji || w0.name.trim()[0].toUpperCase())}</button>
        <div class="wsicp" id="wsicp" hidden><div class="gpal">${TINTS.map(col => `<button class="gsw ${col === tint ? 'on' : ''}" data-a="wscol" data-col="${col}" style="background:${col}" aria-label="${_('Colour {col}', { col })}"></button>`).join('')}</div>
          <input type="hidden" id="wse" value="${esc(w0.emoji ?? '')}">${emojiGrid('wsemo', w0.emoji ?? '')}</div>
        <label class="lbl" for="wsn">${_('Workspace name')}</label><input type="text" id="wsn" value="${esc(w0.name)}">
        <div class="lbl">${_('Privacy')}</div><div class="wspriv"><label><input type="radio" name="wspv" value="open" ${pv === 'open' ? 'checked' : ''}> ${_('Open')}</label><label><input type="radio" name="wspv" value="closed" ${pv === 'closed' ? 'checked' : ''}> ${_('Closed')}</label></div>
        <small class="desc" id="wspvh">${pv === 'open' ? _('Every team member in the account can join') : _('Only invited members can see it')}</small>
        <div class="wsmf"><button class="lnkb" data-a="lecancel">${_('Cancel')}</button><button class="btn" data-a="wseditok" data-id="${w0.id}">${_('Save')}</button></div></div>`);
      pop().classList.add('pmodal');
      break;
    }
    case 'wseditok': {
      const name = val('wsn').trim(); if (!name) { toast(_('Give the workspace a name')); break; }
      const color = (pop().querySelector('.gsw.on') as HTMLElement | null)?.dataset.col;
      const privacy = (pop().querySelector('input[name=wspv]:checked') as HTMLInputElement | null)?.value;
      try { await api('PATCH', `/api/workspaces/${t.dataset.id}`, { name, emoji: val('wse').trim(), color, privacy }); closePop(); await reloadTree(); toast(_('Workspace saved')); render(); } catch (err: any) { toast(err.message); }
      break;
    }
    case 'wsemo': { (document.getElementById('wse') as HTMLInputElement).value = t.dataset.e ?? ''; pop().querySelectorAll('.eb.on').forEach(x => x.classList.remove('on')); t.classList.add('on'); wsPrev(); break; }
    case 'wscol': pop().querySelectorAll('.gsw.on').forEach(x => x.classList.remove('on')); t.classList.add('on'); wsPrev(); break;
    case 'wsicon': { const p0 = document.getElementById('wsicp')!; p0.hidden = !p0.hidden; break; }
    case 'wsaddok': {
      const name = val('wsn').trim(); if (!name) { toast(_('Name is required')); break; }
      const color = (pop().querySelector('.gsw.on') as HTMLElement | null)?.dataset.col;
      const privacy = (pop().querySelector('input[name=wspv]:checked') as HTMLInputElement | null)?.value ?? 'open';
      const out = await api<{ key: string }>('POST', '/api/workspaces', { name, emoji: val('wse').trim(), color, privacy });
      closePop(); await reloadTree(); S.ws = out.key; toast(_('Workspace "{name}" created', { name })); render();
      break;
    }
    case 'bmvws': pop().innerHTML = `<input type="text" id="lsq" class="lsq" placeholder="${_('Search workspaces')}" aria-label="${_('Search workspaces')}" autocomplete="off">` + S.tree.map(x => `<button class="pl wsrow" data-a="bmvwsok" data-w="${x.id}" data-n="${esc(x.name.toLowerCase())}">${wsIcon(x)} ${esc(x.name)}</button>`).join(''); focusLsq(); break;
    case 'bmvwsok': {
      const w0 = S.tree.find(x => x.id === Number(t.dataset.w))!;
      PS.w = w0.id;
      if (w0.folders.length) { pop().innerHTML = `<div class="pop-sec">${_('Folder in {name}', { name: esc(w0.name) })}</div><button class="pl" data-a="bmvf" data-f="">${_('No folder')}</button>` + w0.folders.map(f => `<button class="pl" data-a="bmvf" data-f="${f.id}">${esc(f.name)}</button>`).join(''); break; }
    }
    // falls through when the workspace has no folders
    case 'bmvf': {
      closePop();
      const fid = t.dataset.f ? Number(t.dataset.f) : null;
      await api('PATCH', `/api/boards/${PS.b}`, { workspace_id: PS.w, folder_id: fid });
      await reloadTree();
      const w0 = S.tree.find(x => x.id === PS.w)!;
      toast(_('Board moved to {name}', { name: w0.name }), { label: _('Go to board'), go: 'b' + PS.b });
      render();
      break;
    }
    case 'udep': {
      const uid = Number(t.dataset.u); PS = { u: uid, el: t };
      const cur = deps(t.dataset.v ?? [...t.querySelectorAll('.gpill')].map(x => x.textContent).join(','));
      openPop(t, `<div class="pop-sec">${_('Department')}</div>` + DEPTS.map(d => `<button class="pl lopt ${cur.includes(d) ? 'on' : ''}" data-a="udepok" data-d="${d}">${cur.includes(d) ? '<b class="lck">✓</b>' : ''}${esc(_(d))}</button>`).join(''));
      break;
    }
    case 'udepok': {
      const cell = PS.el as HTMLElement, d = t.dataset.d!;
      const cur = deps([...cell.querySelectorAll('.gpill')].map(x => x.textContent).join(','));
      const next = cur.includes(d) ? cur.filter(x => x !== d) : DEPTS.filter(x => x === d || cur.includes(x));
      if (PS.u) await api('PATCH', `/api/users/${PS.u}`, { department: next.join(', ') }); else NU.dep = next.join(', ');
      cell.innerHTML = next.map(x => `<span class="chip gpill">${esc(x)}</span>`).join('') || `<span class="desc">${PS.u ? _('Set') : _('Department')}</span>`;
      if (!PS.u) cell.insertAdjacentHTML('beforeend', CHEV);
      openPop(cell, `<div class="pop-sec">${_('Department')}</div>` + DEPTS.map(x => `<button class="pl lopt ${next.includes(x) ? 'on' : ''}" data-a="udepok" data-d="${x}">${next.includes(x) ? '<b class="lck">✓</b>' : ''}${esc(_(x))}</button>`).join(''));
      PS.el = cell;
      if (PS.u) toast(_('Saved'));
      break;
    }
    case 'newmonth': {
      const F0 = S.board!;
      const out = await api<{ view: string; created: boolean }>('POST', `/api/boards/${F0.board.id}/new-month`, {});
      S.view[F0.board.id] = 0;
      await reloadBoard();
      toast(out.created ? _('Month "{view}" created and pinned', { view: out.view }) : _('"{view}" is first and pinned', { view: out.view }));
      break;
    }
    case 'fdel': { const fl = [...(curView(F!).filters ?? [])]; fl.splice(Number(t.dataset.i), 1); await saveFilters(fl); break; }
    // ---- calendar view
    case 'calm': { const m = t.dataset.d === '0' ? today().slice(0, 7) : S.calm[F!.board.id] || today().slice(0, 7); const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + Number(t.dataset.d), 1); S.calm[F!.board.id] = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; render(); break; }
    case 'cday': S.keep.cf = { d: t.dataset.d, g: F!.groups[0]?.id, n: '' }; calForm(t); break;
    case 'cev': { e.stopPropagation(); const ii = itemOf(Number(t.dataset.i)); const ev = dated(F!, curView(F!)).find(q => q.id === ii.id)!; S.keep.cf = { id: ii.id, n: ii.name, g: ii.group_id, d: ev.a }; calForm(t); break; }
    case 'cfg': {
      S.keep.cf.n = val('cfn');
      S.keep.cf.g = Number(t.dataset.g);
      if (S.keep.cf.id) {
        await api('PATCH', `/api/items/${S.keep.cf.id}`, { group_id: S.keep.cf.g });
        itemOf(S.keep.cf.id).group_id = S.keep.cf.g;
        await render();
        toast(_('Moved to ') + F!.groups.find(g => g.id === S.keep.cf.g)!.name);
        const ev = document.querySelector(`[data-a=cev][data-i="${S.keep.cf.id}"]`);
        if (ev) calForm(ev);
      } else calForm(null);
      break;
    }
    case 'cfdate': S.keep.cf.n = val('cfn'); openCal(null, S.keep.cf.d, false, async v => { if (v) { S.keep.cf.d = v; await saveCal(); } }); break;
    case 'cfok': S.keep.cf.n = val('cfn'); if (!S.keep.cf.n.trim()) { toast(_('Give it a name first')); break; } closePop(); await saveCal(); break;
    case 'cfdel': closePop(); await api('DELETE', `/api/items/${S.keep.cf.id}`); await reloadBoard(); break;
    case 'cfdone': closePop(); await api('POST', `/api/items/${S.keep.cf.id}/done`); toast(_('Done, moved to the archive')); await reloadBoard(); break;
    // ---- updates drawer
    case 'upd': S.upd = { itemId: it!.id, boardId: F!.board.id }; S.keep.ut = ''; S.keep.replyTo = null; S.keep.dtab = 'updates'; renderDrawer(); break;
    case 'dtab': S.keep.ut = val('ut') || S.keep.ut; S.keep.dtab = t.dataset.k; renderDrawer(); break;
    case 'ulike': await api('POST', `/api/updates/${t.dataset.id}/like`); renderDrawer(); break;
    case 'fmt': {
      const ta = document.getElementById('ut') as HTMLTextAreaElement, a0 = ta.selectionStart, b0 = ta.selectionEnd, sel0 = ta.value.slice(a0, b0), f = t.dataset.f;
      const ins = f === 'b' ? `**${sel0 || 'bold'}**` : f === 'i' ? `_${sel0 || 'italic'}_` : f === 'ul' ? `${a0 && ta.value[a0 - 1] !== '\n' ? '\n' : ''}- ${sel0}` : `${a0 && !/\s/.test(ta.value[a0 - 1]) ? ' ' : ''}@`;
      ta.setRangeText(ins, a0, b0, 'end');
      S.keep.ut = ta.value;
      ta.focus();
      if (f === 'at') macShow();
      break;
    }
    case 'macpick': {
      const ta = document.getElementById('ut') as HTMLTextAreaElement, u = S.users.find(x => x.id === Number(t.dataset.u))!;
      const pos = ta.selectionStart ?? ta.value.length, before = ta.value.slice(0, pos).replace(/@([\p{L}]*)$/u, '@' + firstName(u.name) + ' ');
      ta.value = before + ta.value.slice(pos);
      ta.setSelectionRange(before.length, before.length);
      S.keep.ut = ta.value;
      (S.keep.ments ??= new Set()).add(u.id);
      document.getElementById('mac')!.innerHTML = '';
      ta.focus();
      break;
    }
    case 'mwupd': { const r = t.closest<HTMLElement>('tr')!; S.upd = { itemId: Number(r.dataset.mw), boardId: Number(r.dataset.b) }; S.keep.ut = ''; renderDrawer(); break; }
    case 'updx': S.upd = null; S.keep.dtab = 'updates'; renderDrawer(); break;
    case 'dmore': openPop(t, `<button class="pl" data-a="dcopy">${_('🔗 Copy item link')}</button><button class="pl" data-a="updx">✕ ${_('Close')}</button>`); break;
    case 'dcopy': { closePop(); const u = S.upd; if (u) { await navigator.clipboard?.writeText(`${location.origin}/#b${u.boardId}`).catch(() => {}); toast(_('Link copied')); } break; }
    case 'reply': S.keep.replyTo = Number(t.dataset.id); S.keep.ut = val('ut'); await renderDrawer(); (document.getElementById('ut') as HTMLTextAreaElement).focus(); break;
    case 'replyx': S.keep.replyTo = null; renderDrawer(); break;
    case 'ment': { const ta = document.getElementById('ut') as HTMLTextAreaElement; const u = S.users.find(x => x.id === Number(t.dataset.u))!; ta.value += (ta.value && !ta.value.endsWith(' ') ? ' ' : '') + '@' + firstName(u.name) + ' '; S.keep.ut = ta.value; (S.keep.ments ??= new Set()).add(u.id); ta.focus(); break; }
    case 'attx': S.keep.ut = val('ut'); S.keep.att = (S.keep.att ?? []).filter((_: any, i: number) => i !== Number(t.dataset.i)); await renderDrawer(); break;
    case 'upost': {
      const att: any[] = S.keep.att ?? [];
      const txt = [val('ut').trim(), ...att.map(fileTag)].filter(Boolean).join('\n');
      if (!txt) { toast(_('Write something or attach a file first')); break; }
      try {
        const out = await api<{ mentioned: number[] }>('POST', `/api/items/${S.upd!.itemId}/updates`, { body: txt, parent_id: S.keep.replyTo || undefined, mentions: [...(S.keep.ments ?? [])] });
        S.keep.ut = ''; S.keep.replyTo = null; S.keep.ments = new Set(); S.keep.att = [];
        if (out.mentioned.length) toast(_('Notified ') + out.mentioned.map(id => firstName(S.users.find(u => u.id === id)?.name ?? '')).join(', '));
        await renderDrawer();
      } catch (err: any) { toast(err.message); }
      break;
    }
    // ---- my work. the date opens a calendar and regroups at once; Done removes the item.
    case 'mwdate': {
      const r = MW!.items.find(x => x.item_id === Number(t.closest<HTMLElement>('tr')!.dataset.mw))!;
      // a range item gets the start + end picker (it used to change only the start)
      const isR = r.date_type === 'timeline';
      openCal(t, isR ? { from: r.from, to: r.to } : r.from, isR, async v => {
        if (!v) return;
        await api('PUT', `/api/items/${r.item_id}/values/${r.date_col}`, { value: isR ? { from: v[0], to: v[1] } : v });
        MW = await api<MyWork>('GET', '/api/mywork');
        render();
      });
      break;
    }
    case 'mwst': {
      const r = MW!.items.find(x => x.item_id === Number(t.closest<HTMLElement>('tr')!.dataset.mw))!;
      const F2 = await api<Full>('GET', `/api/boards/${r.board_id}/full`);
      const sc = F2.columns.find(x => x.id === r.status.col)!;
      PS = { mw: r, sc };
      openPop(t, '<div class="lblocks">' + (sc.settings.labels ?? []).map((l: any) => `<button class="lblk" data-a="mwpick" data-v="${l.id}" style="background:${esc(l.color)}">${esc(l.label)}</button>`).join('') + '</div>');
      break;
    }
    case 'mwpick': {
      closePop();
      const out = await api<any>('PUT', `/api/items/${PS.mw.item_id}/values/${PS.sc.id}`, { value: Number(t.dataset.v) });
      if (out.automation?.done?.length) autoToast(out.automation, out.undo);
      MW = await api<MyWork>('GET', '/api/mywork');
      render();
      break;
    }
    // ---- tree and boards
    case 'bmenu': PS = { b: Number(t.dataset.id), el: t }; openPop(t, `<button class="pl" data-a="bren">${_('Rename')}</button>${isAdmin() ? `<button class="pl" data-a="bmvws">${_('Move to workspace')}</button>` : ''}<button class="pl" data-a="btpl">${_('Save as template')}</button>${isAdmin() ? `<button class="pl" data-a="bacc">${_('Access')}</button>` : ''}<button class="pl dng" data-a="bdel">${_('Delete board')}</button>`); break;
    case 'bren': { const b = allBoards().find(x => x.id === PS.b)!; popInput(PS.el, _('Board name'), b.name, async v => { if (v.trim()) { await api('PATCH', `/api/boards/${b.id}`, { name: v.trim() }); await reloadTree(); route(); } }); break; }
    case 'btpl': { const b = allBoards().find(x => x.id === PS.b)!; popInput(PS.el, _('Template name'), b.name + ' template', async v => { if (!v.trim()) return; try { await api('POST', `/api/boards/${b.id}/template`, { name: v.trim() }); await reloadTree(); renderSide(); toast(_('Saved as template "{v}". Find it under Create from template.', { v: v.trim() })); } catch (err: any) { toast(err.message); } }); break; }
    case 'tpldel': popConfirm(t, _('Delete this template? Boards made from it stay.'), async () => { await api('DELETE', `/api/boards/${t.dataset.id}`); await reloadTree(); render(); }); break;
    case 'bacc': closePop(); go('b' + PS.b); setTimeout(() => boardAccess(PS.b), 300); break;
    case 'bdel': { const b = allBoards().find(x => x.id === PS.b)!; popConfirm(PS.el, `Delete "${b.name}"?`, async () => { await api('DELETE', `/api/boards/${b.id}`); toast(_('Board "{name}" deleted', { name: b.name })); await reloadTree(); if (S.cur === 'b' + b.id) go('pg-mywork'); else render(); }); break; }
    case 'badd': popInput(t, _('New board name'), '', async v => { if (!v.trim()) return; const w = S.tree.find(x => x.key === S.ws)!; const out = await api<{ id: number }>('POST', '/api/boards', { workspace_id: w.id, name: v.trim() }); await reloadTree(); go('b' + out.id); }, _('Board name')); break;
    case 'parchive': popConfirm(t, _('Move this project to the archive? It stops feeding My work.'), async () => { await api('PATCH', `/api/boards/${F!.board.id}`, { archived: true }); await reloadTree(); toast(_('Project moved to the archive')); go('pg-archive'); }, _('Move to archive')); break;
    case 'unarch': { const bid = Number(t.dataset.id); await api('PATCH', `/api/boards/${bid}`, { archived: false }); S.keep.archview = null; await reloadTree(); const w0 = wsOfBoard(bid); toast(_('Restored to {workspace}', { workspace: w0?.name ?? 'its workspace' }), { label: _('Go to board'), go: 'b' + bid }); route(); break; }
    case 'archview': if ((e.target as HTMLElement).closest('a')) break; S.keep.archview = Number(t.dataset.id); render(); break;
    case 'archclose': if (e.target !== t && !(e.target as HTMLElement).matches('[data-a=archclose]')) break; S.keep.archview = null; render(); break;
    case 'setlink': { const k = t.dataset.k!; const p = F!.board.meta.project; popInput(t, k === 'brief' ? _('Link to the project brief') : _('Link to the project folder'), p[k] ?? '', async v => { await api('PATCH', `/api/boards/${F!.board.id}`, { meta: { project: { [k]: v.trim() } } }).catch(e => toast(e.message)); await reloadBoard(); }, 'https://'); break; }
    case 'cproj': ({ folders: PFOLD, templates: TPLS } = await api<{ folders: string[]; templates: typeof TPLS }>('GET', '/api/projects/folders')); S.keep.cp = { tpl: TPLS[0]?.key, n: '', f: PFOLD[0] ?? '' }; cprojForm(t); break;
    case 'cpt': S.keep.cp.n = val('cpn'); S.keep.cp.tpl = t.dataset.k; cprojForm(null); break;
    case 'cpf': S.keep.cp.n = val('cpn'); S.keep.cp.f = t.dataset.k; cprojForm(null); break;
    case 'cpok': {
      const n = val('cpn').trim();
      if (!n) { toast(_('Give the project a name first')); break; }
      closePop();
      const out = await api<{ id: number }>('POST', '/api/projects', { name: n, tpl: S.keep.cp.tpl, folder: S.keep.cp.f });
      await reloadTree();
      toast(_('Project created from "{name}"', { name: TPLS.find(x => x.key === S.keep.cp.tpl)?.name ?? '' }));
      go('b' + out.id);
      break;
    }
    case 'cmkt': {
      const tpls = mktTemplates();
      // prefill the name with the first month (from this one on) that has no board yet
      const taken = new Set(allBoards().map(b => b.name.toLowerCase()));
      const m0 = new Date().getMonth();
      const n0 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(k => MF[(m0 + k) % 12]).find(n => !taken.has(n.toLowerCase())) ?? MF[m0];
      S.keep.mk = { src: tpls[0]?.id, n: n0 };
      mktForm(t);
      break;
    }
    case 'mkt': S.keep.mk.n = val('mkn'); S.keep.mk.src = Number(t.dataset.b); mktForm(null); break;
    case 'mkok': {
      const n = val('mkn').trim();
      if (!n) { toast(_('Give the board a name first')); break; }
      closePop();
      const out = await api<{ id: number }>('POST', `/api/boards/${S.keep.mk.src}/duplicate`, { name: n });
      await reloadTree();
      toast(_('Board created from the template'));
      go('b' + out.id);
      break;
    }
    case 'gpdf': {
      // the PDF holds only the Gantt chart (browser "Save as PDF")
      document.body.classList.add('printg');
      const done = () => { document.body.classList.remove('printg'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      setTimeout(done, 1500);
      break;
    }
    case 'gshare': {
      const { url } = await api<{ url: string }>('POST', `/api/boards/${F!.board.id}/share`);
      const full = location.origin + url;
      try { await navigator.clipboard.writeText(full); toast(_('Client link copied. It shows this Gantt read-only and updates live.')); }
      catch { popInput(t, _('Client link (copy it)'), full, () => {}); }
      window.open(full, '_blank', 'noopener');
      await reloadBoard();
      break;
    }
    case 'gunshare': popConfirm(t, _('Stop sharing? The link your client has will no longer open.'), async () => { await api('DELETE', `/api/boards/${F!.board.id}/share`); await reloadBoard(); toast(_('The link no longer works')); }, _('Stop sharing')); break;
    case 'abnew': S.keep.ab = {}; render(); break;
    case 'abx': S.keep.ab = null; render(); break;
    case 'absave': {
      const ab = S.keep.ab, rule: any = { on: ab.on, live: true, mine: true, act: ab.act };
      for (const k of ['col', 'val', 'grp', 'tcol', 'tval', 'tgrp', 'to', 'msg', 'ccol', 'cval']) if (ab[k]) rule[k] = ab[k];
      if (ab.on === 'monthly') delete rule.act;
      if (ab.user) rule.users = [Number(ab.user)];
      rule.s = autoSentence({ ...rule, ttype: ab.ttype, toName: allBoards().find(b => b.key === ab.to)?.name }, S.users as any);
      const { boards } = await api<{ boards: any[] }>('GET', '/api/automations');
      const b = boards.find(x => x.id === Number(ab.b))!;
      await api('PATCH', `/api/boards/${b.id}`, { automations: [...b.automations, rule] });
      S.keep.ab = null;
      toast(_('Automation created'));
      render();
      break;
    }
    case 'abdel': {
      const bid = Number(t.dataset.b), { boards } = await api<{ boards: any[] }>('GET', '/api/automations');
      const b = boards.find(x => x.id === bid)!;
      b.automations.splice(Number(t.dataset.i), 1);
      await api('PATCH', `/api/boards/${bid}`, { automations: b.automations });
      render();
      break;
    }
    case 'autotg': {
      const bid = Number(t.dataset.b);
      const { boards } = await api<{ boards: any[] }>('GET', '/api/automations');
      const b = boards.find(x => x.id === bid)!;
      b.automations[Number(t.dataset.i)].live = !b.automations[Number(t.dataset.i)].live;
      await api('PATCH', `/api/boards/${bid}`, { automations: b.automations });
      render();
      break;
    }
    case 'pwreset': popConfirm(t, _('Give this person a new temporary password?'), async () => { const out = await api<{ temporaryPassword: string }>('PATCH', `/api/users/${t.dataset.u}`, { resetPassword: true }); openPop(t, `<div class="pf"><b>${_('New temporary password')}</b><input type="text" readonly value="${esc(out.temporaryPassword)}" aria-label="${_('Temporary password')}"><small>${_('They choose their own at first login.')}</small></div>`); }, _('Reset')); break;
    case 'keynew': case 'keynewcmd': case 'keydesktop': case 'keydeskgo': case 'keydeskno': case 'keycopy': case 'keydel': await keysClick(a, t, render, (el, text, ok) => popConfirm(el, text, () => { void ok().catch(e => toast(e.message)); })); break;
    case 'psave': {
      try {
        const out = await api<{ user: User }>('PATCH', '/api/me', { name: val('pname').trim(), email: val('pemail').trim(), prefs: { start: (document.getElementById('pstart') as HTMLSelectElement).value } });
        S.me = out.user; S.users = S.users.map(u => (u.id === out.user.id ? { ...u, ...out.user } : u)); toast(_('Profile saved')); render();
      } catch (err: any) { toast(err.message); }
      break;
    }
    case 'prmphoto': { const out = await api<{ user: User }>('PATCH', '/api/me', { photo: null }); S.me = out.user; S.users = S.users.map(u => (u.id === out.user.id ? { ...u, photo: null } : u)); render(); break; }
    case 'invopen': {
      // a new member starts with Projects (edit) + Archive (view); Team is visible to everyone
      const acc: Record<string, string> = {};
      for (const w of S.tree) { if (w.key === 'projects') acc['w' + w.id] = 'edit'; if (w.key === 'archive') acc['w' + w.id] = 'view'; }
      Object.assign(NU, { job: '', kind: 'person', name: '', email: '', dep: '', sched: true, access: acc, done: undefined });
    } openPop(t, inviteHTML()); pop().classList.add('pmodal'); setTimeout(() => (document.getElementById('nu-name') as HTMLInputElement | null)?.focus()); break;
    case 'invkind': NU.kind = t.dataset.v!; if (NU.kind === 'agent') NU.sched = false; invDraw(); break;
    case 'invjob': NU.job = NU.job === t.dataset.v ? '' : t.dataset.v!; invDraw(); break;
    case 'invdep': { const d0 = NU.dep ? NU.dep.split(', ') : [], d = t.dataset.v!; NU.dep = (d0.includes(d) ? d0.filter(x => x !== d) : DEPTS.filter(x => x === d || d0.includes(x))).join(', '); invDraw(); break; }
    case 'invlvl': { const [k, v] = t.dataset.v!.split('|'); NU.access[k] = v; invDraw(); break; }
    case 'invcopy': { const d = NU.done!; void navigator.clipboard?.writeText(`Hi ${firstName(d.name)}, here is your ${BOOT.brand.name} account.\n${location.origin}\nEmail: ${d.email}\nTemporary password: ${d.pw}\nYou choose your own password at the first login.`); toast(_('Invite text copied')); break; }
    case 'nuadd': {
      const access: { workspace_id: number; board_id?: number; level: string }[] = [];
      for (const w of S.tree) {
        const l = NU.access['w' + w.id] ?? 'none';
        if (l === 'view' || l === 'edit') access.push({ workspace_id: w.id, level: l });
        if (l === 'some') for (const b of w.boards) { const bl = NU.access['b' + b.id]; if (bl === 'view' || bl === 'edit') access.push({ workspace_id: w.id, board_id: b.id, level: bl }); }
      }
      try {
        const out = await api<{ temporaryPassword: string; schedule?: number }>('POST', '/api/users', { name: NU.name.trim(), email: NU.email.trim(), department: NU.dep, job: NU.kind === 'agent' ? 'agent' : NU.job, kind: NU.kind, schedule: NU.sched && NU.kind !== 'agent', access });
        S.users = (await api<{ users: User[] }>('GET', '/api/users')).users;
        await reloadTree();
        NU.done = { name: NU.name.trim(), email: NU.email.trim(), pw: out.temporaryPassword, sched: out.schedule ? `${firstName(NU.name.trim())} Schedule` : undefined };
        invDraw(); // the Users page refreshes when the modal closes
      } catch (err: any) { toast(err.message); }
      break;
    }
    case 'bpal': case 'brname': case 'brlogodel': await brandClick(a, t); break;
    case 'pbtn': { const u = Number(t.dataset.u); S.person = S.person === u ? 0 : u; render(); break; }
    case 'pbadd': {
      const have: number[] = S.board!.board.meta?.pbtn ?? [];
      openPop(t, `<div class="pop-sec">${_('Add a person button')}</div>` + S.users.filter(u => u.active !== 0 && u.kind !== 'agent').map(u => `<button class="pl" data-a="pbset" data-u="${u.id}">${avOne(u, 'av sm')} ${esc(u.name)}${have.includes(u.id) ? ' ✓' : ''}</button>`).join(''));
      break;
    }
    case 'pbset': {
      const F0 = S.board!, u = Number(t.dataset.u), have: number[] = F0.board.meta?.pbtn ?? [];
      const next = have.includes(u) ? have.filter(x => x !== u) : [...have, u];
      closePop();
      await api('PATCH', `/api/boards/${F0.board.id}`, { meta: { pbtn: next } });
      F0.board.meta = { ...(F0.board.meta ?? {}), pbtn: next };
      render();
      break;
    }
    case 'summ': {
      const cc = colOf(Number(t.dataset.c)), kind = cc.settings.summary || 'sum', unit = cc.settings.unit || '';
      PS = { c: cc.id };
      openPop(t, `<div class="pop-sec">${_('Show')}</div>` + SUMS.map(([k, l]) => `<button class="pl ${k === kind ? 'on' : ''}" data-a="sumset" data-k="${k}">${l}</button>`).join('')
        + `<div class="pop-sec">${_('Unit')}</div>` + UNITS.map(([k, l]) => `<button class="pl ${k === unit ? 'on' : ''}" data-a="sumunit" data-k="${k}">${l}</button>`).join(''));
      break;
    }
    case 'sumset': case 'sumunit': {
      closePop();
      const cc = colOf(PS.c), k = t.dataset.k!;
      await api('PATCH', `/api/columns/${cc.id}`, { settings: a === 'sumset' ? { ...cc.settings, summary: k } : { ...cc.settings, unit: k, unit_after: k === '%' } });
      await reloadBoard();
      break;
    }
    case 'hubcat': S.keep.hubcat = Number(t.dataset.g); render(); break;
    case 'hubview': if ((e.target as HTMLElement).closest('a, button')) break; S.keep.hubview = Number(t.dataset.i); render(); break;
    case 'hubclose': if (e.target !== t) break; S.keep.hubview = null; render(); break;
    case 'hubfx': S.keep.hub.files = (S.keep.hub.files ?? []).filter((_: any, i: number) => i !== Number(t.dataset.i)); hubFiles(); break;
    case 'hubadd': case 'hubedit': {
      const ii = a === 'hubedit' ? itemOf(Number(t.closest<HTMLElement>('[data-i]')!.dataset.i)) : null;
      const lc = F!.columns.find(x => x.type === 'link'), nc = F!.columns.find(x => x.type === 'long_text' || (x.type === 'text' && /note/i.test(x.title)));
      const fc = F!.columns.find(x => x.type === 'file' && !x.is_subitem);
      const g0 = ii?.group_id ?? (Number(t.dataset.g) || 0);
      S.keep.hub = { id: ii?.id, lc: lc?.id, nc: nc?.id, fc: fc?.id, files: fc && ii ? [...(ii.values[fc.id] ?? [])] : [] };
      // Edit opened from the card view sat under the card overlay (faded, nothing clickable)
      S.keep.hubview = null;
      document.querySelector('.hubov')?.remove();
      // title, link, why this is useful, a file, and a category (required); anyone can add a category
      const cats: [string, string][] = [['', _('Choose a category')], ...F!.groups.map(g => [String(g.id), g.name] as [string, string]), ['new', '+ New category']];
      openPop(t, `<div class="pf hubform"><b>${ii ? _('Edit entry') : _('Add an entry')}</b>
        <label class="lbl" for="hn">${_('Title')}</label><input type="text" id="hn" placeholder="${_('Title')}" value="${esc(ii?.name ?? '')}">
        ${lc ? `<label class="lbl" for="hl">${_('Link')}</label><input type="url" id="hl" placeholder="${_('https:// link (site, Pinterest, Drive, image)')}" value="${esc(ii?.values[lc.id]?.url ?? '')}">` : ''}
        ${nc ? `<label class="lbl" for="hnote">${_('Why this is useful')}</label><textarea id="hnote" placeholder="${_('Why this is useful')}">${esc(ii ? String(ii.values[nc.id] ?? '') : '')}</textarea>` : ''}
        ${fc ? `<label class="lbl">${_('File')}</label><div id="hfiles"></div><label class="btn g attb">${CLIP}${_('Attach file')}<input type="file" id="hf" multiple hidden></label>` : ''}
        <label class="lbl" for="hcat">${_('Category')} <span style="color:var(--danger)">*</span></label>
        <select id="hcat" aria-label="${_('Category')}" required>${cats.map(([v, l]) => `<option value="${v}" ${String(g0) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <input type="text" id="hcatn" placeholder="${_('New category name')}" aria-label="${_('New category name')}" style="display:none">
        <div class="dph">${ii ? `<button class="cb" data-a="hubdel">${_('Delete')}</button>` : '<span></span>'}<button class="btn" data-a="hubok">${ii ? _('Save') : _('Add')}</button></div></div>`);
      pop().classList.add('pmodal'); // a centred modal, Category always visible
      hubFiles();
      setTimeout(() => (document.getElementById('hn') as HTMLInputElement | null)?.focus());
      break;
    }
    case 'hubok': {
      const o = S.keep.hub, n = val('hn').trim(), l = val('hl').trim(), note = (document.getElementById('hnote') as HTMLTextAreaElement | null)?.value.trim() ?? '';
      const catSel = (document.getElementById('hcat') as HTMLSelectElement | null)?.value ?? '', catNew = val('hcatn').trim();
      if (!n) { toast(_('Give it a title first')); break; }
      if (!catSel || (catSel === 'new' && !catNew)) { toast(_('Choose a category first')); break; }
      closePop();
      try {
        let gid = Number(catSel);
        if (catSel === 'new') gid = (await api<{ id: number }>('POST', `/api/boards/${F!.board.id}/groups`, { name: catNew })).id;
        o.g = gid;
        const values: Record<number, any> = {};
        if (o.lc) values[o.lc] = l ? { url: /^https?:/.test(l) ? l : 'https://' + l, text: '' } : null;
        if (o.nc) values[o.nc] = note || null;
        if (o.fc) values[o.fc] = o.files?.length ? o.files : null;
        if (o.id) {
          await api('PATCH', `/api/items/${o.id}`, { name: n, group_id: gid });
          for (const [cid, v] of Object.entries(values)) await api('PUT', `/api/items/${o.id}/values/${cid}`, { value: v });
        } else {
          const { id } = await api<{ id: number }>('POST', `/api/boards/${F!.board.id}/items`, { group_id: o.g, name: n });
          for (const [cid, v] of Object.entries(values)) if (v != null) await api('PUT', `/api/items/${id}/values/${cid}`, { value: v });
        }
      } catch (err: any) { toast(err.message); }
      await reloadBoard();
      break;
    }
    case 'hubdel': closePop(); try { await api('DELETE', `/api/items/${S.keep.hub.id}`); } catch (err: any) { toast(err.message); } await reloadBoard(); break;
    case 'pinok': { const v = val('pin'); closePop(); PI?.(v); break; }
    case 'pcok': closePop(); PC?.(); break;
    case 'pcno': closePop(); break;
  }
});

// Project card (package, length, returning client, roles, points) is stored on the board's meta.project.
async function saveProj(F: Full, patchP: Record<string, any>) {
  const p = { ...F.board.meta.project, ...patchP };
  await api('PATCH', `/api/boards/${F.board.id}`, { meta: { project: p } });
  F.board.meta.project = p;
}

async function boardAccess(boardId: number) {
  const b = allBoards().find(x => x.id === boardId);
  if (!b) return;
  const users = S.users.filter(u => u.role !== 'admin' && u.active !== 0);
  const perms = await Promise.all(users.map(u => api<{ permissions: any[] }>('GET', `/api/permissions?user_id=${u.id}`)));
  $('main').insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:18px;max-width:60ch" id="acc" data-testid="board-access"><h5>${_('Who can open {name}', { name: esc(b.name) })}</h5><p style="margin-top:0">${_('A board setting gives one person a single board without the whole workspace.')}</p>${users.map((u, i) => {
    const lv = perms[i].permissions.find(p => p.board_id === boardId)?.level ?? 'none';
    return `<div class="rule">${avs([u.id])}<span style="flex:1">${esc(u.name)}</span>${sel(['none', 'view', 'edit'], lv, x => { api('PUT', '/api/permissions', { user_id: u.id, workspace_id: b.workspace_id, board_id: boardId, level: x }); }, { cls: 'sm', aria: _('Access for ') + u.name })}</div>`;
  }).join('')}</div>`);
  document.getElementById('acc')!.scrollIntoView();
}

async function saveLabels(c: Col, names: string[]) {
  const key = c.type === 'status' ? 'labels' : 'options';
  const list: any[] = c.settings[key] ?? [];
  let next = Math.max(-1, ...list.map(l => l.id)) + 1;
  const out = names.map((n, i) => list.find(l => l.label === n) ?? (key === 'labels' ? { id: next++, label: n, color: LCOL[(list.length + i) % LCOL.length] } : { id: next++, label: n }));
  await api('PATCH', `/api/columns/${c.id}`, { settings: { ...c.settings, [key]: out } });
  await reloadBoard();
}
async function saveView(p: Partial<View>) {
  const F = S.board!, vi = viewIdx(F);
  const views = F.board.views.map((v, i) => { if (i !== vi) return v; const nv: any = { ...v, ...p }; for (const k of Object.keys(p)) if ((p as any)[k] === undefined) delete nv[k]; return nv; });
  if (F.board.level === 'edit') await api('PATCH', `/api/boards/${F.board.id}`, { views });
  F.board.views = views;
  render();
}
// ---- Advanced filters: rows "Where/And/Or · column · operator · value · value 2", groups, live count
type AfRow = { col?: number; op?: string; val?: any; val2?: any; g?: 1; mode?: 'and' | 'or'; rows?: AfRow[] };
const NOVAL = ['empty', 'not_empty', 'today', 'this_week', 'overdue', 'checked', 'unchecked'];
const TYPEC: Record<string, string> = { status: '#00c875', dropdown: '#00c875', people: '#579bfc', date: '#9d50dd', timeline: '#9d50dd', week: '#9d50dd', numbers: '#fdab3d', formula: '#fdab3d', rating: '#fdab3d', checkbox: '#ff642e' };
function afOps(c: Col): [string, string][] {
  if (['status', 'dropdown', 'people'].includes(c.type)) return [['is', _('is')], ['is_not', _('is not')], ['empty', _('is empty')], ['not_empty', _('is not empty')]];
  if (['numbers', 'formula', 'rating', 'mirror'].includes(c.type)) return [['eq', '='], ['neq', '≠'], ['gt', '>'], ['lt', '<'], ['empty', _('is empty')], ['not_empty', _('is not empty')]];
  if (['date', 'timeline', 'week'].includes(c.type)) return [['between', _('is between')], ['before', _('is before')], ['after', _('is after')], ['today', _('is today')], ['this_week', _('is this week')], ['overdue', _('is overdue')], ['empty', _('is empty')], ['not_empty', _('is not empty')]];
  if (c.type === 'checkbox') return [['checked', _('is checked')], ['unchecked', _('is not checked')]];
  return [['contains', _('contains')], ['not_contains', _('does not contain')], ['empty', _('is empty')], ['not_empty', _('is not empty')]];
}
function toRows(fl: Filter[]): AfRow[] {
  return fl.map(f => f.op === 'group' ? { g: 1 as const, mode: f.mode ?? 'and', rows: toRows(f.sub ?? []) } : f.op === 'between' ? { col: f.col, op: f.op, val: String(f.val).split('|')[0], val2: String(f.val).split('|')[1] } : { col: f.col, op: f.op, val: f.val });
}
function toFilters(rows: AfRow[]): Filter[] {
  const out: Filter[] = [];
  for (const r of rows) {
    if (r.g) { const sub = toFilters(r.rows ?? []); if (sub.length) out.push({ col: 0, op: 'group', mode: r.mode ?? 'and', sub }); continue; }
    if (!r.col || !r.op) continue;
    if (NOVAL.includes(r.op)) { out.push({ col: r.col, op: r.op as Filter['op'] }); continue; }
    if (r.val == null || r.val === '') continue;
    if (r.op === 'between') { if (!r.val2) continue; const [a, b] = [String(r.val), String(r.val2)].sort(); out.push({ col: r.col, op: 'between', val: `${a}|${b}` }); continue; }
    out.push({ col: r.col, op: r.op as Filter['op'], val: ['is', 'is_not', 'eq', 'neq', 'gt', 'lt'].includes(r.op) ? Number(r.val) : r.val });
  }
  return out;
}
const afRows = (p?: string) => p == null || p === '' ? S.keep.af.rows as AfRow[] : (S.keep.af.rows[Number(p)] as AfRow).rows;
function afRowHTML(F: Full, r: AfRow, path: string, idx: number, mode: string, mpath: string): string {
  const lead = idx === 0 ? `<span class="afw">${_('Where')}</span>` : idx === 1 ? `<select class="afm" data-afm="${mpath}" aria-label="${_('And or Or')}"><option value="and" ${mode === 'and' ? 'selected' : ''}>${_('And')}</option><option value="or" ${mode === 'or' ? 'selected' : ''}>${_('Or')}</option></select>` : `<span class="afw">${mode === 'or' ? _('Or') : _('And')}</span>`;
  if (r.g) return `<div class="afrow afg">${lead}<div class="afgb">${(r.rows ?? []).map((x, k) => afRowHTML(F, x, path + '.' + k, k, r.mode ?? 'and', path)).join('')}<button class="lnkb" data-a="afadd" data-p="${path}">+ ${_('New filter')}</button></div><button class="afx" data-a="afdel" data-p="${path}" aria-label="${_('Remove group')}">✕</button></div>`;
  const cols = F.columns.filter(x => !x.is_subitem && !['button', 'board_relation', 'file'].includes(x.type));
  const c = cols.find(x => x.id === r.col);
  const colSel = `<span class="afc">${c ? `<i class="afti" style="background:${TYPEC[c.type] ?? '#c4c4c4'}"></i>` : ''}<select data-afp="${path}" data-k="col" aria-label="${_('Column')}"><option value="">${_('Column')}</option>${cols.map(x => `<option value="${x.id}" ${x.id === r.col ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>${c ? `<button class="afcx" data-a="afdel" data-p="${path}" aria-label="${_('Remove this filter')}">✕</button>` : ''}</span>`;
  if (!c) return `<div class="afrow">${lead}${colSel}<select disabled aria-label="${_('Condition')}"><option>${_('Condition')}</option></select><input disabled placeholder="${_('Value')}" aria-label="${_('Value')}"></div>`;
  const ops = afOps(c), op = r.op && ops.some(o => o[0] === r.op) ? r.op : ops[0][0];
  r.op = op;
  const opSel = `<select data-afp="${path}" data-k="op" aria-label="${_('Condition')}">${ops.map(([k, l]) => `<option value="${k}" ${k === op ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  let vals = '';
  if (!NOVAL.includes(op)) {
    const opts: [string, string][] = c.type === 'status' ? (c.settings.labels ?? []).map((l: any) => [String(l.id), l.label]) : c.type === 'dropdown' ? (c.settings.options ?? []).map((o: any) => [String(o.id), o.label]) : c.type === 'people' ? S.users.filter(u => u.active !== 0).map(u => [String(u.id), u.name]) : [];
    if (opts.length) vals = `<select data-afp="${path}" data-k="val" aria-label="${_('Value')}"><option value="">${_('Value')}</option>${opts.map(([k, l]) => `<option value="${k}" ${String(r.val) === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    else if (['date', 'timeline', 'week'].includes(c.type)) {
      const db0 = (k: string, v: any) => `<button class="afd ${v ? '' : 'ph'} ${S.keep.afCal?.p === path && S.keep.afCal?.k === k ? 'on' : ''}" data-a="afcal" data-p="${path}" data-k="${k}" aria-label="${k === 'val' ? _('Date') : _('Second date')}">${v ? fdl(v) : _('Pick a date')}${CHEV}</button>`;
      vals = db0('val', r.val) + (op === 'between' ? db0('val2', r.val2) : '');
    }
    else vals = `<input type="${['numbers', 'formula', 'rating', 'mirror'].includes(c.type) ? 'number' : 'text'}" data-afp="${path}" data-k="val" value="${esc(r.val ?? '')}" placeholder="${_('Value')}" aria-label="${_('Value')}">`;
  }
  return `<div class="afrow">${lead}${colSel}${opSel}${vals}</div>`;
}
// the filter's own calendar, in the panel (the same look as the other calendars)
function afCalHTML() {
  const c0 = S.keep.afCal; if (!c0) return '';
  const { y, m } = c0, first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), td = today();
  const path = String(c0.p).split('.').map(Number);
  const r: AfRow = path.length > 1 ? S.keep.af.rows[path[0]].rows[path[1]] : S.keep.af.rows[path[0]];
  const cur = (r as any)[c0.k];
  let h = `<div class="afcal dp"><div class="dph"><button class="cb" data-a="afcalm" data-d="-1" aria-label="${_('Previous month')}">‹</button><b>${MF[m]} ${y}</b><button class="cb" data-a="afcalm" data-d="1" aria-label="${_('Next month')}">›</button></div><div class="dpg">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<i>${x}</i>`).join('')}${'<span></span>'.repeat(first)}`;
  for (let d = 1; d <= n; d++) { const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; h += `<button class="dpd ${ds === cur ? 'on' : ''} ${ds === td ? 'tdy' : ''}" data-a="afday" data-d="${ds}">${d}</button>`; }
  return h + '</div></div>';
}
function afHTML() {
  const F = S.board!, v = curView(F), all = F.items.filter(i => !i.parent_id), n = all.filter(i => match(F, i, v)).length;
  const af = S.keep.af;
  return `<div class="afp"><div class="afh"><b>${_('Advanced filters')}</b><span class="desc">${n === all.length ? _('Showing all {n} items', { n }) : _('Showing {n} of {all} items', { n, all: all.length })}</span><span style="flex:1"></span>
    <button class="lnkb" data-a="afclear">${_('Clear all')}</button>${F.board.level === 'edit' ? `<button class="btn g sm" data-a="afsave">${_('Save to this view')}</button><button class="btn g sm" data-a="fsave">${_('Save as new view')}</button>` : ''}</div>
    <div class="afrows">${(af.rows as AfRow[]).map((r, i) => afRowHTML(F, r, String(i), i, af.mode, '')).join('')}</div>${afCalHTML()}
    <div class="afadd"><button class="lnkb" data-a="afadd" data-p="">+ ${_('New filter')}</button><button class="lnkb" data-a="afgrp">+ ${_('New group')}</button></div>
    <div class="aff"><button class="lnkb" data-a="afquick">${_('Switch to quick filters')}</button></div></div>`;
}
function afOpen(t: Element) {
  openPop(t, afHTML());
  const p = pop(); p.classList.add('afpop');
  const bv = document.getElementById('bv')?.getBoundingClientRect();
  p.style.width = Math.min(1100, Math.max(640, (bv?.width ?? 900) - 40)) + 'px';
  placePop();
}
function afDraw() { pop().innerHTML = afHTML(); }
async function afApply() {
  await saveFilters(toFilters(S.keep.af.rows), S.keep.af.mode);
  const b = document.querySelector('[data-a=fadd]');
  if (b && pop().style.display === 'block') { popFrom = b; afDraw(); placePop(); }
}
async function saveFilters(filters: Filter[], fmode?: 'and' | 'or') {
  const F = S.board!, vi = viewIdx(F);
  const views = F.board.views.map((v, i) => (i === vi ? { ...v, filters, ...(fmode ? { fmode } : {}) } : v));
  if (F.board.level === 'edit') await api('PATCH', `/api/boards/${F.board.id}`, { views });
  F.board.views = views;
  render();
}
async function saveCal() {
  const o = S.keep.cf, F = S.board!, c = dateCol(F, curView(F))!;
  const v = c.type === 'timeline' ? { from: o.d, to: o.d } : o.d;
  if (o.id) {
    const it = itemOf(o.id);
    if (o.n.trim() && o.n.trim() !== it.name) { const out = await api<{ tree_changed?: boolean }>('PATCH', `/api/items/${o.id}`, { name: o.n.trim() }); if (out.tree_changed) { await reloadTree(); toast(_('Project board and payment item created')); } }
    await api('PUT', `/api/items/${o.id}/values/${c.id}`, { value: v });
  } else await api('POST', `/api/boards/${F.board.id}/items`, { group_id: o.g, name: o.n.trim(), values: { [c.id]: v } });
  await reloadBoard();
}

// calendar size: live while dragging, saved to the user's prefs on release
function setCalZoom(z: number, save: boolean) {
  z = Math.round(z * 100) / 100;
  document.querySelectorAll<HTMLElement>('.calbox').forEach(b => b.style.setProperty('--calz', String(z)));
  const r = document.getElementById('calz') as HTMLInputElement | null; if (r) r.value = String(z);
  const p = { ...JSON.parse(S.me?.prefs || '{}'), calz: z }; if (S.me) S.me.prefs = JSON.stringify(p);
  if (save) void api('PATCH', '/api/me', { prefs: { calz: z } }).catch(() => {});
}
document.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'calz') setCalZoom(Number(t.value), false); });
document.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.id === 'calz') setCalZoom(Number(t.value), true); });
// the Invite modal keeps what was typed when it redraws
document.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'nu-name') NU.name = t.value; else if (t.id === 'nu-email') NU.email = t.value; else if (t.id === 'nu-sched') NU.sched = t.checked; });
function invDraw() { const p = pop(), sc = p.scrollTop; p.innerHTML = inviteHTML(); p.scrollTop = sc; }
document.addEventListener('change', async e => {
  { const wt = e.target as HTMLInputElement; const wr = wt.closest?.<HTMLElement>('[data-wsid]');
    if (wr && wt.dataset.wsf) { try { await api('PATCH', `/api/workspaces/${wr.dataset.wsid}`, { [wt.dataset.wsf]: wt.value }); await reloadTree(); toast(_('Saved')); render(); } catch (err: any) { toast(err.message); } return; } }
  const at = e.target as HTMLInputElement;
  if (at.dataset?.afp != null && S.keep.af) {
    const path = at.dataset.afp.split('.').map(Number), k = at.dataset.k as keyof AfRow;
    const r: AfRow = path.length > 1 ? S.keep.af.rows[path[0]].rows[path[1]] : S.keep.af.rows[path[0]];
    (r as any)[k] = k === 'col' ? (at.value ? Number(at.value) : undefined) : at.value;
    if (k === 'col') { r.op = undefined; r.val = undefined; r.val2 = undefined; }
    if (k === 'op' && (r.op === 'between') !== !!r.val2) r.val2 = r.val2 ?? undefined;
    await afApply();
    return;
  }
  if (at.dataset?.afm != null && S.keep.af) { if (at.dataset.afm === '') S.keep.af.mode = at.value; else S.keep.af.rows[Number(at.dataset.afm)].mode = at.value; await afApply(); return; }
  if (at.dataset?.hide) {
    const id = Number(at.dataset.hide), h0 = curView(S.board!).hide ?? [];
    await saveView({ hide: at.checked ? h0.filter(x => x !== id) : [...h0, id] });
    return;
  }
  if ((e.target as HTMLInputElement).name === 'wspv') { const h0 = document.getElementById('wspvh'); if (h0) h0.textContent = (e.target as HTMLInputElement).value === 'open' ? _('Every team member in the account can join') : _('Only invited members. Add the people in Permissions.'); }
  const t = e.target as HTMLInputElement;
  if (await brandChange(t)) return;
  if (t.id === 'gcv') { S.client = t.checked; render(); }
  else if (t.id === 'pphoto' && t.files?.[0]) {
    try {
      const f = await upload(t.files[0]);
      const out = await api<{ user: User }>('PATCH', '/api/me', { photo: f.id });
      S.me = out.user; S.users = S.users.map(u => (u.id === out.user.id ? { ...u, photo: out.user.photo } : u)); toast(_('Photo saved')); render();
    } catch (err: any) { toast(err.message); }
  }
  else if (t.dataset.uf && t.closest('tr[data-u]')) {
    const uid = Number(t.closest<HTMLElement>('tr[data-u]')!.dataset.u), k = t.dataset.uf;
    try { await api('PATCH', `/api/users/${uid}`, { [k]: t.type === 'checkbox' ? t.checked : t.value }); toast(_('Saved')); S.users = (await api<{ users: User[] }>('GET', '/api/users')).users; } catch (err: any) { toast(err.message); }
  }
  else if (t.id === 'hcat') { const ni = document.getElementById('hcatn') as HTMLInputElement; ni.style.display = t.value === 'new' ? '' : 'none'; if (t.value === 'new') ni.focus(); }
  else if (t.id === 'hf' && t.files?.length) {
    try { for (const f of [...t.files]) { const u = await upload(f); S.keep.hub.files = [...(S.keep.hub.files ?? []), { name: u.name, url: `${u.url}?n=${encodeURIComponent(u.name)}` }]; } } catch (err: any) { toast(err.message); }
    t.value = ''; hubFiles();
  }
  else if (t.id === 'uf' && t.files?.length) {
    S.keep.ut = val('ut');
    try { for (const f of [...t.files]) S.keep.att = [...(S.keep.att ?? []), await upload(f)]; } catch (err: any) { toast(err.message); }
    await renderDrawer();
  }
  else if (t.dataset.a === 'ppkg' && S.board) { await saveProj(S.board, { pkg: t.value.trim() }); toast(_('Saved')); }
  else if (t.dataset.a === 'pret' && S.board) { await saveProj(S.board, { ret: t.checked }); render(); }
  else if (t.dataset.a === 'sumu') { const c = colOf(Number(t.dataset.c)); await api('PATCH', `/api/columns/${c.id}`, { settings: { ...c.settings, unit: t.value, unit_after: t.value === '%' } }); await reloadBoard(); }
  else if (t.dataset.a === 'sumk') { const c = colOf(Number(t.dataset.c)); await api('PATCH', `/api/columns/${c.id}`, { settings: { ...c.settings, summary: t.value } }); await reloadBoard(); }
});
// instant custom tooltip for [data-tip] (battery segments), no native title delay
document.addEventListener('mouseover', e => {
  const el = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
  let tip = document.getElementById('tip');
  if (!el) { if (tip) tip.style.display = 'none'; return; }
  if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  tip.textContent = el.dataset.tip!;
  tip.style.display = 'block';
  const r = el.getBoundingClientRect();
  tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 4, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
  tip.style.top = (r.top - tip.offsetHeight - 6) + 'px';
});
document.addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'ut') { S.keep.ut = t.value; macShow(); }
  if (t.id === 'wsn' || t.id === 'wse') wsPrev();
  if (t.id === 'sbq') { S.keep.sbq = t.value; sideFilter(t.value); }
  if (t.id === 'arq') { const q = t.value.trim().toLowerCase(); document.querySelectorAll<HTMLElement>('.archcard').forEach(c => { c.hidden = !!q && !c.dataset.n!.includes(q); }); }
  if (t.id === 'lsq') {
    const q = t.value.trim().toLowerCase();
    let exact = false;
    pop().querySelectorAll<HTMLElement>('[data-n]').forEach(b => { const n = b.dataset.n!; b.hidden = !!q && !n.includes(q); if (n === q) exact = true; });
    pop().querySelectorAll<HTMLElement>('.lclr').forEach(b => { b.hidden = !!q; });
    const cr = pop().querySelector<HTMLElement>('.lcreate');
    if (cr) { cr.hidden = !q || exact; cr.textContent = `+ Create "${t.value.trim()}"`; }
  }
  // automation builder text fields: keep the sentence and the Create button in step while typing
  if (t.dataset.ab && S.keep.ab) {
    const ab = S.keep.ab;
    ab[t.dataset.ab] = t.value;
    const p = document.querySelector('[data-testid=auto-sentence]');
    if (p) p.textContent = autoSentence({ ...ab, users: ab.user ? [Number(ab.user)] : [], toName: allBoards().find(b => b.key === ab.to)?.name }, S.users as any);
    (document.querySelector('[data-a=absave]') as HTMLButtonElement | null)?.toggleAttribute('disabled', !abReady());
  }
  else if (t.id === 'q') {
    S.q = t.value;
    const pos = t.selectionStart ?? t.value.length;
    render().then(() => { const q = document.getElementById('q') as HTMLInputElement | null; if (q) { q.focus(); q.setSelectionRange(pos, pos); } });
  }
});
document.addEventListener('keydown', async e => {
  if (e.key === 'Escape' && (e.target as HTMLElement).id === 'sbq') { S.keep.sbq = ''; S.keep.sbqOn = false; sideFilter(''); renderSide(); return; }
  if (e.key === 'Escape' && (e.target as HTMLElement).id === 'ut' && document.querySelector('#mac')?.innerHTML) { document.getElementById('mac')!.innerHTML = ''; return; }
  if (e.key === 'Escape') { if (pop().style.display === 'block') closePop(); else if (S.keep.hubview) { S.keep.hubview = null; render(); } else if (S.upd) { S.upd = null; renderDrawer(); } return; }
  // Ctrl/Cmd+F on a board focuses the board search
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && S.board && S.cur?.startsWith('b')) {
    const q = document.getElementById('q') as HTMLInputElement | null;
    if (q) { e.preventDefault(); q.focus(); q.select(); return; }
  }
  // @mention list: ↑ ↓ move, Enter / Tab pick, Esc closes
  if ((e.target as HTMLElement).id === 'ut' && document.querySelector('#mac .macr')) {
    const rows = [...document.querySelectorAll<HTMLElement>('#mac .macr')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.keep.macI = ((S.keep.macI ?? 0) + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; macShow(); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); rows[Math.min(S.keep.macI ?? 0, rows.length - 1)].click(); return; }
  }
  // ↑/↓ move through the picker
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && pop().style.display === 'block' && pop().querySelector('#lsq')) {
    const els = [...pop().querySelectorAll<HTMLElement>('#lsq, [data-n]:not([hidden]), .lcreate:not([hidden])')];
    const k = els.indexOf(document.activeElement as HTMLElement);
    const n = els[Math.max(0, Math.min(els.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { e.preventDefault(); n.focus(); }
    return;
  }
  if (e.key !== 'Enter') return;
  const t = e.target as HTMLInputElement;
  if (t.id === 'pin') { e.preventDefault(); (pop().querySelector('[data-a="pinok"]') as HTMLElement).click(); }
  else if (t.id === 'cfn') { e.preventDefault(); (pop().querySelector('[data-a="cfok"]') as HTMLElement | null)?.click(); }
  else if (t.id === 'cpn') { e.preventDefault(); (pop().querySelector('[data-a="cpok"]') as HTMLElement).click(); }
  else if (t.id === 'mkn') { e.preventDefault(); (pop().querySelector('[data-a="mkok"]') as HTMLElement).click(); }
  else if (t.id === 'lsq') { e.preventDefault(); const b = [...pop().querySelectorAll<HTMLElement>('[data-n]')].find(x => !x.hidden); (b ?? pop().querySelector<HTMLElement>('.lcreate:not([hidden])'))?.click(); }
  else if (t.id === 'newlab') { e.preventDefault(); (pop().querySelector('[data-a="labadd"]') as HTMLElement).click(); }
  else if (t.id === 'fval') { e.preventDefault(); (pop().querySelector('[data-in="1"]') as HTMLElement | null)?.click(); }
  else if (t.dataset.add !== undefined && t.value.trim()) {
    const g = t.dataset.add;
    // in a month view (e.g. November on All Payments) the new item gets a date in that month, so it belongs to the view
    const F0 = S.board!, cv = curView(F0), dc = cv.month ? F0.columns.find(x => x.title === cv.col && (x.type === 'date' || x.type === 'timeline')) : undefined;
    const d0 = cv.month ? (today().startsWith(cv.month) ? today() : cv.month + '-01') : '';
    const values = dc ? { [dc.id]: dc.type === 'timeline' ? { from: d0, to: d0 } : d0 } : undefined;
    const out = await api<{ id: number; tree_changed?: boolean }>('POST', `/api/boards/${F0.board.id}/items`, { group_id: Number(g), name: t.value.trim(), values });
    S.fresh[out.id] = Date.now();
    if (out.tree_changed) { await reloadTree(); toast(_('Project board and payment item created')); }
    await reloadBoard();
    (document.querySelector(`[data-add="${g}"]`) as HTMLInputElement | null)?.focus();
  } else if (t.dataset.addsub !== undefined && t.value.trim()) {
    const p = t.dataset.addsub;
    await api('POST', `/api/boards/${S.board!.board.id}/items`, { parent_id: Number(p), name: t.value.trim() });
    await reloadBoard();
    (document.querySelector(`[data-addsub="${p}"]`) as HTMLInputElement | null)?.focus();
  } else if (t.dataset.f === 'bdesc' && e.shiftKey) return; // Shift+Enter: a new line in the description
  else if (t.isContentEditable) { e.preventDefault(); t.blur(); }
});
document.addEventListener('focusout', async e => {
  const t = e.target as HTMLElement;
  if (!t.isContentEditable || !S.board) return;
  const F = S.board, f = t.dataset.f, txt = (t.textContent ?? '').trim();
  // focus can leave a cell after the board was re-rendered or switched; ignore cells that no longer exist
  if (!F || !t.isConnected && f !== 'name') return;
  if (f === 'bname') { if (txt && txt !== F.board.name) { await api('PATCH', `/api/boards/${F.board.id}`, { name: txt }); F.board.name = txt; await reloadTree(); renderSide(); } else t.textContent = F.board.name; return; }
  if (f === 'bdesc') {
    const d = t.innerText.trim(); // keeps the line breaks
    if (d !== F.board.description) { F.board.description = d; await api('PATCH', `/api/boards/${F.board.id}`, { description: d }); }
    const more = t.parentElement?.querySelector<HTMLElement>('.bmore');
    if (more && !t.closest('.all')) more.hidden = t.scrollHeight <= t.clientHeight + 1;
    return;
  }
  if (f === 'grp') { const g = F.groups.find(x => x.id === Number(t.dataset.g)); if (!g) return; if (txt && txt !== g.name) { await api('PATCH', `/api/groups/${g.id}`, { name: txt }); g.name = txt; } else t.textContent = g.name; return; }
  if (f === 'col') { const c = F.columns.find(x => x.id === Number(t.dataset.c)); if (!c) return; if (txt && txt !== c.title) { await api('PATCH', `/api/columns/${c.id}`, { title: txt }); await reloadBoard(); } else t.textContent = c.title; return; }
  const tr = t.closest<HTMLElement>('tr[data-i]');
  if (!tr) return;
  const it = F.items.find(i => i.id === Number(tr.dataset.i));
  if (!it) return;
  if (f === 'name') { if (txt && txt !== it.name) { const out = await api<{ tree_changed?: boolean }>('PATCH', `/api/items/${it.id}`, { name: txt }); it.name = t.title = txt; if (out.tree_changed) { await reloadTree(); toast(_('Project board and payment item created')); await reloadBoard(); } } else t.textContent = it.name; return; }
  const c = colOf(Number(t.closest<HTMLElement>('td')!.dataset.c));
  const nv = f === 'num' ? (txt === '' ? null : parseFloat(txt.replace(/[^0-9.\-]/g, ''))) : txt === '' ? null : txt;
  if (typeof nv === 'number' && Number.isNaN(nv)) { render(); return; }
  if ((nv ?? null) !== (it.values[c.id] ?? null)) await setVal(it, c, nv);
});

onBrandChange(() => { void render(); });
void boot();
