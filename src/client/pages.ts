// The pages that are not boards: My work, Archive and everything in Admin.
import { _, _n } from './i18n.js';
import { BUB, avOne, toast, type User } from './state.js';
import { S, esc, href, fd, avs, api, sel, isAdmin, CHEV, TINTS, wsTint, wsIcon, type Workspace } from './state.js';

export const PG: Record<string, string> = {
  'pg-mywork': _('My work'), 'pg-branding': _('Branding'), 'pg-archive': _('Archive'), 'pg-users': _('Users'), 'pg-perms': _('Permissions'), 'pg-autos': _('Automations'), 'pg-agents': _('Agents'), 'pg-profile': _('Profile'), 'pg-templates': _('Templates'), 'pg-wspaces': _('Workspaces'),
};
const T1 = (t: string) => `<h1>${esc(t)}</h1>`;

export type MyWork = { today: string; weekEnd: string; items: any[] };
// My work: Item · 💬 · Group (colour dot) · Board · Date (dark pill) · Status;
// no People / Priority; coloured group titles; a timeline shows only its END date
export function myWorkHTML(w: MyWork) {
  const names: [string, string, string][] = [['overdue', _('Overdue'), '#EC4C67'], ['today', _('Today'), '#2E9E6B'], ['week', _('This week'), '#3BA3C6']];
  let h = T1(_('My work')) + '';
  names.forEach(([k, nm, col]) => {
    const rs = w.items.filter(r => r.cat === k);
    h += `<div class="sec mwsec" style="color:${col}" data-testid="mw-${k}">${nm}<small>${_n(rs.length, '{n} item', '{n} items')}</small></div>`;
    if (!rs.length) { h += `<p class="note">${k === 'today' ? _('Nothing due today.') : _('Nothing here.')}</p>`; return; }
    // resizable columns (drag a header edge, remembered); the Board link opens a new tab
    const ws: number[] = JSON.parse(localStorage.getItem('mwcols2') || '[]');
    const th = (k: number, label: string, cls = '') => `<th class="${cls} mwth" data-mwk="${k}">${label}${k < 5 ? `<span class="mwrz" data-mwrz="${k}" aria-hidden="true"></span>` : ''}</th>`; // Status takes the free space
    const vars = [340, 52, 220, 240, 130, 140].map((d, i) => `--m${i}:${ws[i] || d}px`).join(';');
    h += `<div class="tw mwtw" style="--gc:${col}"><table class="mwt" style="${vars};width:max(100%,calc(var(--m0) + var(--m1) + var(--m2) + var(--m3) + var(--m4) + 140px))"><colgroup>${[0, 1, 2, 3, 4].map(i => `<col style="width:var(--m${i})">`).join('')}<col></colgroup><thead><tr>${th(0, '', 'nm')}${th(1, '', 'mwu')}${th(2, _('Group'))}${th(3, _('Board'))}${th(4, _('Date'))}${th(5, _('Status'))}</tr></thead><tbody>${rs.map(r => {
      const date = r.date_type === 'timeline' ? fd(r.to) : fd(r.from);
      return `<tr data-mw="${r.item_id}" data-b="${r.board_id}">
      <td class="nm"><span title="${esc(r.name)}">${esc(r.name)}</span></td>
      <td class="mwu"><button class="ub" data-a="mwupd" aria-label="${_('Open updates')}" title="${_('Open updates')}">${BUB}</button></td>
      <td class="mwg" title="${esc(r.group ?? '')}"><span class="gdot" style="background:${esc(r.color ?? '#c4c4c4')}"></span>${esc(r.group ?? '')}</td>
      <td class="mwbd"><a class="mwb" title="${esc(r.board)}" href="/#b${r.board_id}" target="_blank" rel="noopener">${esc(r.board)}</a></td>
      <td class="ed mwd" data-a="mwdate"><span class="dpill ${k === 'overdue' ? 'late' : ''}">${date}</span></td>
      <td class="st" ${r.status ? 'data-a="mwst"' : ''} title="${esc(r.status?.label ?? '')}" style="background:${esc(r.status?.color ?? '#c4c4c4')}">${esc(r.status?.label ?? '')}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  });
  return h;
}

export async function archiveHTML() {
  const { boards } = await api<{ boards: { id: number; name: string; workspace: string; folder: string | null; folder_link: string; brief: string }[] }>('GET', '/api/archived-boards');
  const url = (u: string) => (/^https?:\/\//i.test(u) ? u : 'https://' + u);
  // search at the top; a project opens here as a card (name + folder link); Open = full project; Restore = back to its folder
  const open = S.keep.archview ? boards.find(b => b.id === S.keep.archview) : undefined;
  return T1(_('Archive')) + `<input type="search" id="arq" class="sbq arq" placeholder="${_('Search archived projects (name, client, number)')}" aria-label="${_('Search archived projects')}" autocomplete="off">`
    + (boards.length ? `<div class="grid archgrid">${boards.map(b => `<div class="card archcard" data-a="archview" data-id="${b.id}" data-n="${esc(b.name.toLowerCase())}" role="button" tabindex="0"><h5>${esc(b.workspace)}${b.folder ? ' · ' + esc(b.folder) : ''}</h5><b>${esc(b.name)}</b>${b.folder_link ? `<a class="tlink" href="${href(url(b.folder_link))}" target="_blank" rel="noopener">📁 ${_('Project folder')}</a>` : ''}</div>`).join('')}</div>` : `<p class="desc">${_('Nothing archived yet.')}</p>`)
    + (open ? `<div class="hubov" data-a="archclose"><div class="hubdlg card" role="dialog" aria-modal="true" aria-label="${esc(open.name)}" style="--gc:var(--accent)">
      <div class="lc1"><span class="chip cat">${_('Archived')} · ${esc(open.workspace)}${open.folder ? ' · ' + esc(open.folder) : ''}</span><span class="sp"></span><button class="cb" data-a="archclose" aria-label="${_('Close')}">✕</button></div>
      <h2>${esc(open.name)}</h2>
      <p>${open.folder_link ? `<a class="btn g" href="${href(url(open.folder_link))}" target="_blank" rel="noopener">📁 ${_('Project folder')}</a>` : `<span class="desc">${_('No project folder linked.')}</span>`} ${open.brief ? `<a class="btn g" href="${href(url(open.brief))}" target="_blank" rel="noopener">📄 ${_('Project brief')}</a>` : ''}</p>
      <footer><button class="btn" data-a="gob" data-id="${open.id}">${_('Open')}</button>${isAdmin() ? `<button class="btn y" data-a="unarch" data-id="${open.id}">${_('Restore')}</button>` : ''}</footer></div></div>` : '');
}

export async function permsHTML() {
  const { users } = await api<{ users: any[] }>('GET', '/api/users');
  const perms = await Promise.all(users.map(u => api<{ permissions: any[] }>('GET', `/api/permissions?user_id=${u.id}`)));
  let h = T1(_('Permissions')) + `<p class="desc">${_('Access per workspace. For a single board, open its ⋯ menu in the left panel and choose Access.')}</p><div class="tw" style="--gc:var(--ink);margin-top:16px"><table data-testid="perm-table"><thead><tr><th style="min-width:240px;text-align:left">${_('Person')}</th>`
    + S.tree.map(w => `<th>${w.emoji} ${esc(w.name)}</th>`).join('') + '<th></th></tr></thead><tbody>';
  users.forEach((u, ui) => {
    const lv = (wid: number) => perms[ui].permissions.find(p => p.workspace_id === wid && p.board_id == null)?.level ?? 'none';
    h += `<tr data-u="${u.id}"><td style="text-align:left">${avs([u.id])} ${esc(u.name)} <span class="pill">${u.role}</span>${u.must_change_password ? ` <span class="pill">${_('not logged in yet')}</span>` : ''}</td>`
      + S.tree.map(w => u.role === 'admin' ? `<td>${_('edit')}</td>` : `<td>${sel(['none', 'view', 'edit'], lv(w.id), x => { api('PUT', '/api/permissions', { user_id: u.id, workspace_id: w.id, board_id: null, level: x }); }, { cls: 'sm', aria: `${w.name} access for ${u.name}` })}</td>`).join('')
      + `<td><button class="cb" data-a="pwreset" data-u="${u.id}">${_('Reset password')}</button></td></tr>`;
  });
  h += '</tbody></table></div>';
  h += `<p class="note">${_('To add a person or an agent, use')} <button class="lnk" data-a="go" data-id="pg-users">${_('Users')}</button>.</p>`;
  return h;
}

// Rules made in the app: When <trigger> then <action>, sentence builder.
export function autoSentence(a: any, users: { id: number; name: string }[]) {
  const who = (a.users ?? []).map((u: number) => users.find(x => x.id === u)?.name ?? '').filter(Boolean).join(', ') || _('someone');
  const col = a.col || '...', val = a.val || '...', to = a.toName || a.to || '...', msg = a.msg || '...', tcol = a.tcol || '...';
  if (a.on === 'monthly') return _('Every month on the 1st, create "{msg}" in this board', { msg });
  const when = a.on === 'create' ? _('When an item is created') : a.on === 'button' ? _('When {col} is clicked', { col })
    : a.on === 'change' ? (a.col ? _('When {col} changes', { col }) : _('When any column changes')) : a.on === 'date' ? _('When {col} arrives', { col })
    : a.grp ? _('When {col} changes to {val} in {group}', { col, val, group: a.grp }) : _('When {col} changes to {val}', { col, val });
  const cond = a.ccol ? ' ' + _('and only if {col} is {val}', { col: a.ccol, val: a.cval || '...' }) : '';
  const then = a.act === 'move' ? _('move it to {to}', { to }) : a.act === 'archive' ? _('archive it') : a.act === 'delete' ? _('delete it')
    : a.act === 'group' ? _('move it to group {group}', { group: a.tgrp || '...' }) : a.act === 'notify' ? _('notify {who}', { who }) + (a.msg ? `: "${a.msg}"` : '')
    : a.act === 'create' ? _('create an item in {to}', { to }) : a.act === 'update' ? _('post the update "{msg}"', { msg })
    : a.act === 'set' ? (a.ttype === 'people' ? _('assign {who} as {col}', { who, col: tcol }) : a.ttype === 'date' ? _('set {col} to today', { col: tcol }) : a.ttype === 'checkbox' ? _('check {col}', { col: tcol }) : _('set {col} to {val}', { col: tcol, val: a.tval || '...' })) : '...';
  return `${when}${cond}, ${then}`;
}
// Boards grouped by workspace; folder name added so two "November" boards can be told apart.
export function boardOptions(filter: (b: any) => boolean, by: 'id' | 'key' = 'id'): [string, string][] {
  const out: [string, string][] = [];
  for (const w of S.tree) {
    const bs = w.boards.filter(b => b.kind === 'board' && filter(b) && (by === 'id' || b.key));
    if (!bs.length) continue;
    out.push(['§', `${w.emoji ? w.emoji + ' ' : ''}${w.name}`]);
    for (const b of bs) { const f = w.folders.find(x => x.id === b.folder_id)?.name; out.push([by === 'id' ? String(b.id) : b.key!, f ? `${f} / ${b.name}` : b.name]); }
  }
  return out;
}
let AB: any = null;
const RESET: Record<string, string[]> = { b: ['on', 'col', 'val', 'grp', 'act', 'tcol', 'tval', 'tgrp', 'to', 'user', 'msg', 'ccol', 'cval'], on: ['col', 'val', 'grp', 'act', 'msg'], col: ['val'], act: ['tcol', 'tval', 'tgrp', 'to', 'user', 'msg'], tcol: ['tval', 'user'], ccol: ['cval'] };
export async function autoBuilderHTML() {
  if (!S.keep.ab) return `<button class="btn" data-a="abnew">+ ${_('New automation')}</button>`;
  const ab = S.keep.ab;
  if (ab.b && (!AB || AB.board.id !== Number(ab.b))) AB = await api<any>('GET', `/api/boards/${ab.b}/full`);
  const F = ab.b ? AB : null;
  const cols = F ? F.columns.filter((c: any) => !c.is_subitem) : [];
  const dd = (k: string, list: [string, string][], ph: string) => sel(list, ab[k] ?? '', v => { ab[k] = v; for (const x of RESET[k] ?? []) delete ab[x]; }, { aria: ph, ph, cls: 'abdd' }).replace('data-a="ddo"', `data-a="ddo" data-ab="${k}"`);
  const labelsOf = (c: any): [string, string][] => c?.type === 'status' ? c.settings.labels.map((l: any) => [l.label, l.label]) : c?.type === 'dropdown' ? c.settings.options.map((o: any) => [o.label, o.label]) : c?.type === 'people' ? (S.users as any[]).map(u => [u.name, u.name]) : c?.type === 'checkbox' ? [['checked', 'checked']] : [];
  const st = cols.find((c: any) => c.title === ab.col && c.type === 'status');
  const tc = cols.find((c: any) => c.title === ab.tcol), cc = cols.find((c: any) => c.title === ab.ccol);
  ab.ttype = tc?.type;
  const people = (S.users as any[]).filter(u => u.active !== 0).map(u => [String(u.id), u.name] as [string, string]);
  let h = `<div class="card abuild" data-testid="auto-builder"><h5>${_('New automation')}</h5><div class="abrow"><b>${_('Board')}</b>${dd('b', boardOptions(() => true), _('Choose a board'))}</div>`;
  if (F) {
    h += `<div class="abrow"><b>${_('When')}</b>${dd('on', [['status', _('a status changes to...')], ['change', _('a column changes')], ['create', _('an item is created')], ['date', _('a date arrives')], ['button', _('a button is clicked')], ['monthly', _('every month on the 1st')]], _('Trigger'))}`;
    if (ab.on === 'status') h += dd('col', cols.filter((c: any) => c.type === 'status').map((c: any) => [c.title, c.title]), _('Column')) + (st ? `<span>${_('to')}</span>` + dd('val', labelsOf(st), _('Label')) : '') + dd('grp', [['', _('in any group')], ...F.groups.map((g: any) => [g.name, 'in ' + g.name] as [string, string])], _('in any group'));
    if (ab.on === 'change') h += dd('col', [['', _('any column')], ...cols.map((c: any) => [c.title, c.title] as [string, string])], _('any column'));
    if (ab.on === 'date') h += dd('col', cols.filter((c: any) => ['date', 'timeline', 'week'].includes(c.type)).map((c: any) => [c.title, c.title]), _('Date column'));
    if (ab.on === 'button') h += dd('col', cols.filter((c: any) => c.type === 'button').map((c: any) => [c.title, c.title]), _('Button'));
    h += '</div>';
    if (ab.on && ab.on !== 'monthly') {
      h += `<div class="abrow"><b>${_('And only if')}</b>${dd('ccol', [['', _('no condition')], ...cols.filter((c: any) => ['status', 'dropdown', 'people', 'checkbox', 'text'].includes(c.type)).map((c: any) => [c.title, c.title] as [string, string])], _('no condition'))}`;
      if (cc) h += `<span>${_('is')}</span>` + (cc.type === 'text' ? `<input type="text" data-ab="cval" value="${esc(ab.cval ?? '')}" placeholder="${_('Text')}" aria-label="${_('Condition value')}">` : dd('cval', [...labelsOf(cc), ['(empty)', '(empty)'], ['(not empty)', '(not empty)']], _('Value')));
      h += '</div>';
      h += `<div class="abrow"><b>${_('Then')}</b>${dd('act', [['set', _('set a column')], ['notify', _('notify someone')], ['update', _('post an update')], ['create', _('create an item in another board')], ['group', _('move to group')], ['move', _('move to board')], ['archive', _('archive the item')], ['delete', _('delete the item')]], _('Action'))}`;
      if (ab.act === 'set') {
        h += dd('tcol', cols.filter((c: any) => ['status', 'people', 'date', 'checkbox', 'text'].includes(c.type)).map((c: any) => [c.title, c.title]), _('Column'));
        if (tc?.type === 'status') h += `<span>${_('to')}</span>` + dd('tval', labelsOf(tc), _('Label'));
        if (tc?.type === 'text') h += `<input type="text" data-ab="tval" value="${esc(ab.tval ?? '')}" placeholder="${_('Text')}" aria-label="${_('Text')}">`;
        if (tc?.type === 'people') h += dd('user', people, _('Person'));
      }
      if (ab.act === 'notify') h += dd('user', people, _('Person')) + `<input type="text" data-ab="msg" value="${esc(ab.msg ?? '')}" placeholder="${_('Message (optional)')}" aria-label="${_('Message')}">`;
      if (ab.act === 'update') h += `<input type="text" data-ab="msg" value="${esc(ab.msg ?? '')}" placeholder="${_('Update text')}" aria-label="${_('Update text')}">`;
      if (ab.act === 'group') h += dd('tgrp', F.groups.map((g: any) => [g.name, g.name]), _('Group'));
      if (ab.act === 'move') h += dd('to', boardOptions(b => b.id !== F.board.id, 'key'), _('Board'));
      if (ab.act === 'create') h += dd('to', boardOptions(b => b.id !== F.board.id, 'key'), _('Board'));
      h += '</div>';
    }
    if (ab.on === 'monthly') h += `<div class="abrow"><b>${_('Then')}</b><span>${_('create the item')}</span><input type="text" data-ab="msg" value="${esc(ab.msg ?? '')}" placeholder="${_('Item name, e.g. Monthly report')}" aria-label="${_('Item name')}"><span>${_('in this board')}</span></div>`;
  }
  const ready = abReady();
  const rule = { ...ab, users: ab.user ? [Number(ab.user)] : [], toName: S.tree.flatMap(w => w.boards).find(b => b.key === ab.to)?.name };
  h += `<p class="sentence" data-testid="auto-sentence">${F && ab.on ? esc(autoSentence(rule, S.users as any)) : _('Choose a board and what should happen.')}</p>
    <div class="dph"><button class="cb" data-a="abx">${_('Cancel')}</button><button class="btn" data-a="absave" ${ready ? '' : 'disabled'}>${_('Create automation')}</button></div></div>`;
  return h;
}
export function abReady() {
  const ab = S.keep.ab, F = ab?.b ? AB : null;
  if (!F) return false;
  const cols = F.columns.filter((c: any) => !c.is_subitem), tc = cols.find((c: any) => c.title === ab.tcol);
  return !!(ab.on && (ab.on === 'monthly' ? !!ab.msg : ab.act && (ab.on !== 'status' || (ab.col && ab.val)) && (!['button', 'date'].includes(ab.on) || ab.col)
    && (!ab.ccol || ab.cval) && (ab.act !== 'set' || (ab.tcol && (tc?.type !== 'status' || ab.tval) && (tc?.type !== 'people' || ab.user)))
    && (ab.act !== 'notify' || ab.user) && (ab.act !== 'update' || ab.msg) && (ab.act !== 'group' || ab.tgrp) && (!['move', 'create'].includes(ab.act) || ab.to)));
}

export async function autosHTML() {
  const { boards } = await api<{ boards: { id: number; name: string; automations: any[] }[] }>('GET', '/api/automations');
  let h = T1(_('Automations')) + ''
    + await autoBuilderHTML();
  // grouped by workspace (one card per workspace, a small heading per board)
  const wsOf = (id: number) => S.tree.find(w => w.boards.some(x => x.id === id));
  const order = [...S.tree.map(w => w.key), ''];
  const withRules = boards.filter(b => b.automations.length);
  for (const key of order) {
    const list = withRules.filter(b => (wsOf(b.id)?.key ?? '') === key);
    if (!list.length) continue;
    const w = S.tree.find(x => x.key === key);
    h += `<section class="card autows" style="margin-top:14px"><h4>${w ? `${esc(w.emoji)} ${esc(w.name)}` : _('Other boards')}</h4>`;
    list.forEach(b => {
    h += `<div class="autob"><h5>${esc(b.name)}</h5>${b.automations.map((a, i) => `<div class="rule"><button class="sw ${a.live ? 'on' : ''}" data-a="autotg" data-b="${b.id}" data-i="${i}" aria-label="${_('Toggle automation')}"></button><span>${esc(a.s)}</span>${a.mine ? `<span class="pill">${_('yours')}</span><button class="cb" data-a="abdel" data-b="${b.id}" data-i="${i}" aria-label="${_('Delete automation')}">✕</button>` : ''}</div>`).join('')}</div>`;
    });
    h += '</section>';
  }
  return h;
}

export async function agentsHTML() {
  const { users } = await api<{ users: User[] }>('GET', '/api/users');
  const ag = users.filter(u => u.kind === 'agent');
  return T1(_('Agents')) + `
    <div class="grid">${ag.map(u => `<div class="card"><div style="display:flex;gap:10px;align-items:center">${avOne(u, 'av lg')}<div><b>${esc(u.name)}</b><br><small>${esc(u.email ?? '')}</small></div></div><p><span class="pill">${u.active ? _('Active') : _('Off')}</span> <span class="pill">${_('Agent')}</span>${u.must_change_password ? ` <span class="pill">${_('not logged in yet')}</span>` : ''}</p></div>`).join('') || `<p class="desc">${_('No agent accounts yet.')}</p>`}</div>`;
}

// ---------------------------------------------------------------- Users panel (admin) and Profile
export const JOBS = ['designer', 'developer', 'manager', 'marketing', 'sales', 'finance', 'support', 'agent', 'other'];
const JOB_NAMES: Record<string, string> = { designer: _('Designer'), developer: _('Developer'), manager: _('Manager'), marketing: _('Marketing'), sales: _('Sales'), finance: _('Finance'), support: _('Support'), agent: _('Agent'), other: _('Other') };
const jobName = (j: string) => JOB_NAMES[j] ?? j;
// Department is a multi-select with fixed options (grey pills)
export const DEPTS = ['Design', 'Development', 'Marketing', 'Sales', 'Operations', 'Finance', 'Management']; // i18n
export const deps = (s?: string | null) => String(s ?? '').split(',').map(x => x.trim()).filter(Boolean);
/** the last loaded Users list (the ⋯ menu reads name / email from it) */
export let UL: User[] = [];
export async function usersHTML() {
  const { users } = await api<{ users: User[] }>('GET', '/api/users');
  UL = users;
  const row = (u: User) => `<tr data-u="${u.id}" class="${u.active ? '' : 'uoff'}"><td class="unm"><div class="uname">${avOne(u)}<div class="untx"><span class="unl"><b>${esc(u.name)}</b>${u.kind === 'agent' ? `<span class="pill utag">${_('Agent')}</span>` : ''}</span><small>${esc(u.email ?? '')}</small></div></div></td>
    <td>${sel([['member', _('Member')], ['admin', _('Admin')]], u.role, x => { void api('PATCH', `/api/users/${u.id}`, { role: x }).then(() => toast(_('Saved'))).catch(e => toast(e.message)); }, { cls: 'sm', aria: _('Access for {name}', { name: u.name }) })}</td>
    <td class="udep" data-a="udep" data-u="${u.id}" role="button" tabindex="0" aria-label="${_('Department of {name}', { name: esc(u.name) })}">${deps(u.department).map(d => `<span class="chip gpill">${esc(_(d))}</span>`).join('') || '<span class="uplus" aria-hidden="true">+</span>'}</td>
    <td>${sel([['', _('Not set')], ...JOBS.map(j => [j, jobName(j)] as [string, string])], u.job ?? '', x => { void api('PATCH', `/api/users/${u.id}`, { job: x }).then(() => toast(_('Saved'))).catch(e => toast(e.message)); }, { cls: 'sm', aria: _('Role of {name}', { name: u.name }) })}</td>
    <td><input type="checkbox" data-uf="active" ${u.active ? 'checked' : ''} aria-label="${_('{name} active', { name: esc(u.name) })}"></td>
    <td class="uact"><button class="more umore" data-a="umenu" data-u="${u.id}" aria-label="${_('Edit {name}', { name: esc(u.name) })}" title="${_('Edit')}">⋯</button></td></tr>`;
  return T1(_('Users')) + `
    <div class="tw" style="--gc:var(--ink)"><table data-testid="users-table" class="users"><thead><tr><th style="text-align:left">${_('Person')}</th><th>${_('Access')}</th><th>${_('Department')}</th><th>${_('Role')}</th><th>${_('Active')}</th><th></th></tr></thead><tbody>${users.map(row).join('')}</tbody></table></div>
    <div class="uinv"><button class="btn y" data-a="invopen">+ ${_('Invite person')}</button><small class="desc">${_('Only the admin invites. They get a temporary password and choose their own at first login.')}</small></div>`;
}

/** Invite person modal . Everything is inline: a dropdown inside the modal would replace it. */
export function inviteHTML() {
  if (NU.done) return `<div class="wsmodal invm" data-testid="invite"><button class="wsmx" data-a="lecancel" aria-label="${_('Close')}">✕</button><h2>${_('{name} is invited', { name: esc(NU.done.name) })}</h2>
    <p>${_('Send them the link, their email and this temporary password. It is shown only once; at the first login they choose their own.')}</p>
    <div class="invpw"><code id="invpw">${esc(NU.done.pw)}</code><button class="cb" data-a="invcopy">${_('Copy invite text')}</button></div>
    ${NU.done.sched ? `<p class="desc">"${esc(NU.done.sched)}" was created in Projects > ${_('Schedules; it shows as My schedule for them.')}</p>` : ''}
    <div class="wsmf"><button class="btn" data-a="lecancel">${_('Done')}</button></div></div>`;
  const chip = (a: string, v: string, on: boolean, l: string) => `<button type="button" class="ichip ${on ? 'on' : ''}" data-a="${a}" data-v="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`;
  const deps0 = NU.dep ? NU.dep.split(', ') : [];
  const lvl = (k: string) => NU.access[k] ?? 'none';
  const seg = (k: string, opts: [string, string][]) => `<span class="iseg">${opts.map(([v, l]) => chip('invlvl', k + '|' + v, lvl(k) === v, l)).join('')}</span>`;
  const wsRows = S.tree.filter(w => w.key !== 'archive').map(w => w.key === 'team' ? `<div class="iacc fixed" data-testid="inv-team"><span class="iaw">${esc(w.name)}</span><span class="ifix" title="${_('Every member can edit Team')}">${_('Edit · everyone')}</span></div>` : `<div class="iacc"><span class="iaw">${esc(w.name)}</span>${seg('w' + w.id, [['none', _('No access')], ['view', _('View')], ['edit', _('Edit')], ['some', _('Some boards')]])}</div>`
    + (lvl('w' + w.id) === 'some' ? `<div class="iboards">${w.boards.map(b => `<div class="iacc sub"><span class="iaw">${esc(b.name)}</span>${seg('b' + b.id, [['none', _('No access')], ['view', _('View')], ['edit', _('Edit')]])}</div>`).join('')}</div>` : '')).join('');
  return `<div class="wsmodal invm" data-testid="invite"><button class="wsmx" data-a="lecancel" aria-label="${_('Close')}">✕</button><h2>${_('Invite person')}</h2>
    <label class="lbl" for="nu-name">${_('Name')}</label><input type="text" id="nu-name" value="${esc(NU.name)}" placeholder="${_('First and last name')}">
    <label class="lbl" for="nu-email">${_('Email')}</label><input type="email" id="nu-email" value="${esc(NU.email)}" placeholder="${_('name@example.com')}">
    <div class="lbl">${_('Account')}</div><div class="ichips">${chip('invkind', 'person', NU.kind === 'person', _('Person'))}${chip('invkind', 'agent', NU.kind === 'agent', _('Agent'))}</div>
    <div class="lbl">${_('Department')}</div><div class="ichips">${DEPTS.map(d => chip('invdep', d, deps0.includes(d), _(d))).join('')}</div>
    <div class="lbl">${_('Role')}</div><div class="ichips">${JOBS.filter(j => j !== 'agent').map(j => chip('invjob', j, NU.job === j, jobName(j))).join('')}</div>
    <label class="chk"><input type="checkbox" id="nu-sched" ${NU.sched ? 'checked' : ''}> ${_('Create a schedule for this person')}</label>
    <div class="lbl">${_('Access')}</div><div class="iaccs">${wsRows}</div>
    <div class="wsmf"><button class="lnkb" data-a="lecancel">${_('Cancel')}</button><button class="btn" data-a="nuadd">${_('Send invite')}</button></div></div>`;
}

/** the Add person form (our dropdowns keep their value here) */
export const NU: { job: string; kind: string; name: string; email: string; dep: string; sched: boolean; access: Record<string, string>; done?: { name: string; email: string; pw: string; sched?: string } } = { job: '', kind: 'person', name: '', email: '', dep: '', sched: true, access: {} };

// Admin > Workspaces: drag ⋮⋮ to reorder, rename, icon (emoji or colour), delete when empty
export function workspacesHTML() {
  const GP = TINTS;
  return T1(_('Workspaces')) + `<div class="wsadm" data-testid="ws-admin">${S.tree.map(w => `<div class="wsadr" draggable="true" data-wsid="${w.id}">
    <span class="rdrag" aria-hidden="true">⋮⋮</span>${wsIcon(w)}
    <input type="text" class="ui" data-wsf="name" value="${esc(w.name)}" aria-label="${_('Name of {name}', { name: esc(w.name) })}">
    <button type="button" class="cb wsemo" data-a="wsemopick" data-id="${w.id}" aria-label="${_('Emoji of {name}', { name: esc(w.name) })}">${w.emoji ? esc(w.emoji) : _('Emoji')}</button>
    <span class="gpal">${GP.map(c => `<button class="gsw ${wsTint(w) === c ? 'on' : ''}" data-a="wscolset" data-col="${c}" style="background:${c}" aria-label="${_('Colour {c}', { c })}"></button>`).join('')}</span>
    <small class="desc">${_n(w.boards.length, '{n} board', '{n} boards')}</small>
    <button class="cb dng" data-a="wsdel" data-id="${w.id}">${_('Delete')}</button></div>`).join('')}</div>
    <p class="desc">${_('Drag ⋮⋮ to change the order in the workspace switcher. A workspace can be deleted when its boards are moved or archived.')}</p>`;
}

export async function templatesHTML() {
  const { templates } = await api<{ templates: { id: number; name: string; kind: string; workspace_id: number; workspace: string; items: number }[] }>('GET', '/api/templates');
  const wss = S.tree.filter(w => w.key !== 'archive');
  return T1(_('Templates')) + `
    <div class="tw" style="--gc:var(--ink)"><table data-testid="tpl-table"><thead><tr><th style="text-align:left;min-width:220px">${_('Template')}</th><th>${_('Items')}</th><th>${_('Workspace')}</th><th></th></tr></thead><tbody>${templates.map(t => `<tr data-t="${t.id}"><td style="text-align:left"><b>${esc(t.name)}</b>${t.kind === 'board' ? ` <span class="pill">${_('board')}</span>` : ''}</td><td>${t.items}</td>
      <td>${sel(wss.map(w => [String(w.id), `${w.emoji} ${w.name}`] as [string, string]), String(t.workspace_id), x => { void api('PATCH', `/api/templates/${t.id}`, { workspace_id: Number(x) }).then(() => toast(_('Template moved'))).catch(e => toast(e.message)); }, { cls: 'sm', aria: _('Workspace of {name}', { name: t.name }) })}</td>
      <td><button class="cb" data-a="gob" data-id="${t.id}">${_('Open board')}</button> <button class="cb" data-a="tpldel" data-id="${t.id}">${_('Delete')}</button></td></tr>`).join('') || `<tr><td colspan="4">${_('No templates yet.')}</td></tr>`}</tbody></table></div>`;
}

export function profileHTML() {
  const u = S.me!, pr = JSON.parse(u.prefs || '{}');
  const starts: [string, string][] = [['pg-mywork', _('My work')], ['mysched', _('My schedule')]];
  return T1(_('Profile')) + `<div class="prof card">
    <div class="pphoto">${avOne(u, 'av xl')}<label class="btn g attb">${_('Change photo')}<input type="file" id="pphoto" accept="image/*" hidden></label>${u.photo ? `<button class="lnk" data-a="prmphoto">${_('Remove photo')}</button>` : ''}</div>
    <div class="pfields">
      <label class="lbl" for="pname">${_('Name')}</label><input type="text" id="pname" value="${esc(u.name)}">
      <label class="lbl" for="pemail">${_('Email')}</label><input type="email" id="pemail" value="${esc(u.email ?? '')}">
      <label class="lbl">${_('Password')}</label><div><button class="btn g" data-a="go" data-id="account">${_('Change password')}</button></div>
      <label class="lbl" for="pstart">${_('Open after login')}</label><select id="pstart">${starts.map(([v, l]) => `<option value="${v}" ${pr.start === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div style="margin-top:12px"><button class="btn" data-a="psave">${_('Save')}</button></div>
    </div></div>`;
}

export function treeWs(key: string): Workspace | undefined { return S.tree.find(w => w.key === key); }
