// Profile > API keys: personal keys for AI agents (MCP) and scripts. A key is shown once, right after it is made.
import { S, api, esc, toast } from './state.js';
import { _ } from './i18n.js';

type Key = { id: number; name: string; prefix: string; created_at: string; last_used_at: string | null };
type Log = { key_name: string; method: string; path: string; status: number; at: string };
let fresh: { name: string; key: string; copied?: boolean; desktop?: boolean } | null = null;
/** Old Claude Desktop keys, while the page asks whether to delete them before connecting again. */
let ask: Key[] | null = null;

/** Keys that the Connect Claude Desktop button made (or that someone named the same way). */
const isDesktopKey = (k: Key) => k.name === 'Claude Desktop' || k.name.startsWith('Claude Desktop (');

/** The command that connects Claude Code (and other agents that speak MCP over HTTP) to this Wednesday. */
const setupCommand = (key: string) => `claude mcp add --transport http wednesday ${location.origin}/mcp --header "Authorization: Bearer ${key}"`;

const day = (s: string | null) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : _('never'));

export async function keysHTML() {
  const [{ keys }, { log }] = await Promise.all([api<{ keys: Key[] }>('GET', '/api/keys'), api<{ log: Log[] }>('GET', '/api/keys/log')]);
  return `<div class="card keys" data-testid="api-keys"><h2>${_('API keys')}</h2>
    ${fresh?.desktop ? `<div class="keycopied" role="status" data-testid="key-desktop"><b>${_('Wednesday.mcpb is downloading. Now:')}</b>
      <ol class="keysteps"><li>${_('Open Wednesday.mcpb (double-click it in your Downloads). Claude Desktop shows Install: click it.')}</li>
      <li>${fresh.copied ? _('When Claude Desktop asks for the Wednesday API key, paste it (Ctrl+V, or ⌘V on a Mac): it is already copied.') : _('When Claude Desktop asks for the Wednesday API key, copy the key below and paste it there.')}</li>
      <li>${_('Then open Claude Desktop and say: show my tasks in Wednesday')}</li></ol>
      <small>${_('After you leave this page, the key will not be shown again.')}</small></div>` : ''}
    ${!fresh?.desktop && fresh?.copied === true ? `<div class="keycopied" role="status" data-testid="key-copied"><b>${_('Copied. Paste it in your terminal (or your AI agent settings) to connect. After you leave this page, the key will not be shown again.')}</b>
      <small>${_("Don't paste the key into a chat: chats keep history.")}</small></div>` : ''}
    ${!fresh?.desktop && fresh?.copied === false ? `<div class="keycopied" role="status" data-testid="key-copied"><b>${_('The command could not be copied. Copy the key below and put it in place of YOUR_KEY in the command further down.')}</b>
      <small>${_("Don't paste the key into a chat: chats keep history.")}</small></div>` : ''}
    <p class="note">${_('A key lets an AI agent or a script use Wednesday as you: it sees and changes exactly what you can. Keep it secret, and delete it when you no longer need it.')}</p>
    ${fresh ? `<div class="keynew" role="status"><b>${_('Your new key for {name}. Copy it now: it will not be shown again.', { name: esc(fresh.name) })}</b>
      <div class="keyrow"><input type="text" id="keyval" readonly value="${esc(fresh.key)}" aria-label="${_('New API key')}"><button class="btn" data-a="keycopy">${_('Copy')}</button></div></div>` : ''}
    ${document.querySelector('.pvbar') ? '' : `<div class="keydesk"><button class="btn" data-a="keydesktop" data-testid="connect-desktop">${_('Connect Claude Desktop')}</button>
      <small>${_('Then open Claude Desktop and say: show my tasks in Wednesday')}</small>
      ${ask ? `<div class="keyask" role="group" data-testid="desktop-ask"><b>${_('Delete your old Claude Desktop keys?')}</b>
        <label><input type="checkbox" id="keyaskdel" checked> ${_('Delete {names}. A Claude Desktop that still uses them stops working.', { names: ask.map(k => esc(k.name)).join(', ') })}</label>
        <div><button class="btn" data-a="keydeskgo" data-testid="desktop-go">${_('Continue')}</button> <button class="cb" data-a="keydeskno">${_('Cancel')}</button></div></div>` : ''}</div>`}
    <div class="keyrow"><input type="text" id="keyname" maxlength="80" placeholder="${_('Name, for example Claude Desktop')}" aria-label="${_('Name of the new key')}"><button class="btn" data-a="keynew">${_('Create key')}</button><button class="btn" data-a="keynewcmd">${_('Create key and copy setup command')}</button></div>
    ${keys.length ? `<div class="keyscroll"><table class="keyt"><thead><tr><th>${_('Name')}</th><th>${_('Key')}</th><th>${_('Created')}</th><th>${_('Last used')}</th><th></th></tr></thead><tbody>${keys.map(k => `<tr data-k="${k.id}"><td>${esc(k.name)}</td><td><code>${esc(k.prefix)}…</code></td><td>${day(k.created_at)}</td><td>${day(k.last_used_at)}</td><td><button class="cb" data-a="keydel" data-id="${k.id}" data-n="${esc(k.name)}">${_('Delete')}</button></td></tr>`).join('')}</tbody></table></div>` : `<p class="note">${_('No keys yet.')}</p>`}
    <details${fresh?.copied === false ? ' open' : ''}><summary>${_('Connect an AI agent')}</summary>
      <p>${_('Claude Code and other agents that speak MCP over HTTP:')}</p>
      <pre>${esc(setupCommand('YOUR_KEY'))}</pre>
      <p>${_('Claude Desktop and agents that start a program: download {file}, then see docs/MCP.md.', { file: `<a href="/wednesday-mcp.mjs" download>wednesday-mcp.mjs</a>` })}</p>
    </details>
    ${log.length ? `<details><summary>${_('What your keys did lately')}</summary><div class="keyscroll"><table class="keyt"><tbody>${log.map(l => `<tr><td>${day(l.at)}</td><td>${esc(l.key_name)}</td><td><code>${esc(l.method)} ${esc(l.path)}</code></td><td>${l.status}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
  </div>`;
}

/** Clicks of this card; true when handled. */
export async function keysClick(a: string, t: HTMLElement, rerender: () => unknown, confirm: (el: HTMLElement, text: string, ok: () => Promise<void>) => void) {
  if (a === 'keynew' || a === 'keynewcmd') {
    const name = (document.getElementById('keyname') as HTMLInputElement).value.trim();
    try {
      const out = await api<{ key: string }>('POST', '/api/keys', { name });
      fresh = { name, key: out.key };
      // the whole command goes to the clipboard, for a terminal or an agent's settings; it is never shown on the page
      if (a === 'keynewcmd') fresh.copied = await navigator.clipboard.writeText(setupCommand(out.key)).then(() => true, () => false);
      await rerender();
      if (a === 'keynew') (document.getElementById('keyval') as HTMLInputElement | null)?.select();
      else document.querySelector('[data-testid=key-copied]')?.scrollIntoView({ block: 'nearest' });
    }
    catch (e: any) { toast(e.message); }
    return true;
  }
  if (a === 'keydeskno') { ask = null; await rerender(); return true; }
  if (a === 'keydesktop' || a === 'keydeskgo') {
    // Claude Desktop will reach this address: https, or http only on this computer
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
    if (location.protocol !== 'https:' && !local) { toast(_('Claude Desktop needs the https:// address of your Wednesday. Plain http:// works only on this computer.')); return true; }
    let old: Key[] = [];
    try {
      if (a === 'keydesktop') {
        // connecting again: first ask whether the keys of earlier connections should go
        const { keys } = await api<{ keys: Key[] }>('GET', '/api/keys');
        const mine = keys.filter(isDesktopKey);
        if (mine.length) { ask = mine; await rerender(); document.querySelector('[data-testid=desktop-ask]')?.scrollIntoView({ block: 'nearest' }); return true; }
      } else {
        if ((document.getElementById('keyaskdel') as HTMLInputElement | null)?.checked) old = ask ?? [];
        ask = null;
      }
      // the day in the name tells keys apart when someone connects again
      const name = `Claude Desktop (${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })})`;
      const out = await api<{ key: string }>('POST', '/api/keys', { name });
      fresh = { name, key: out.key, desktop: true };
      // the old keys go only after the new one exists, so a failure never leaves the person with none
      for (const k of old) await api('DELETE', `/api/keys/${k.id}`).catch(() => toast(_('Could not delete the key {name}. Delete it in the list below.', { name: k.name })));
      // the key goes to the clipboard, for the Install window; the downloaded file does not contain it
      fresh.copied = await navigator.clipboard.writeText(out.key).then(() => true, () => false);
      const dl = document.createElement('a');
      dl.href = '/api/keys/claude-desktop.mcpb'; // the server puts in its own address
      dl.download = 'Wednesday.mcpb';
      document.body.append(dl); dl.click(); dl.remove();
      await rerender();
      document.querySelector('[data-testid=key-desktop]')?.scrollIntoView({ block: 'nearest' });
    } catch (e: any) { toast(e.message); }
    return true;
  }
  if (a === 'keycopy') {
    const v = (document.getElementById('keyval') as HTMLInputElement).value;
    try { await navigator.clipboard.writeText(v); toast(_('Key copied')); } catch { (document.getElementById('keyval') as HTMLInputElement).select(); }
    return true;
  }
  if (a === 'keydel') {
    confirm(t, _('Delete the key {name}? Programs that use it stop working at once.', { name: t.dataset.n ?? '' }), async () => {
      await api('DELETE', `/api/keys/${t.dataset.id}`); fresh = null; toast(_('Key deleted')); await rerender();
    });
    return true;
  }
  return false;
}
/** Leaving the page forgets the key that was shown. */
export const forgetKey = () => { fresh = null; ask = null; };
void S;
