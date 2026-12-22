// Read-only client link for a project Gantt: no login, live (the page refreshes the chart every 20 s).
import { localDay } from '../day.js';
import { Router } from 'express';
import crypto from 'node:crypto';
import type { DB } from '../db.js';
import { noKey, requireUser } from '../auth.js';
import { boardLevel, atLeast } from '../perms.js';
import { brandHTML, escHTML as esc, getBranding } from '../branding.js';
import { ganttHTML, isClientStep, span, type GanttRow } from '../../shared/gantt.js';

function boardByToken(db: DB, token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) return undefined;
  return db.prepare("SELECT id, name, views FROM boards WHERE archived = 0 AND json_extract(meta, '$.share') = ?").get(token) as { id: number; name: string; views: string } | undefined;
}

function chart(db: DB, b: { id: number; views: string }) {
  const cols = db.prepare('SELECT id, title, type FROM columns WHERE board_id = ? AND is_subitem = 0 ORDER BY position').all(b.id) as { id: number; title: string; type: string }[];
  const gv = (JSON.parse(b.views) as { t: string; col?: string }[]).find(v => v.t === 'gantt');
  const dc = cols.find(c => c.title === gv?.col && (c.type === 'date' || c.type === 'timeline')) ?? cols.find(c => c.type === 'timeline' || c.type === 'date');
  if (!dc) return '<p>No schedule yet.</p>';
  const sg = cols.find(c => c.title === 'Show in Gantt' && c.type === 'checkbox');
  const groups = db.prepare('SELECT id, name, color FROM groups WHERE board_id = ? ORDER BY position').all(b.id) as { id: number; name: string; color: string }[];
  const val = (item: number, col: number) => { const r = db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(item, col) as { value: string } | undefined; return r ? JSON.parse(r.value) : null; };
  const rows: GanttRow[] = [];
  for (const g of groups) {
    const its = (db.prepare('SELECT id, name FROM items WHERE group_id = ? AND parent_id IS NULL AND archived = 0 ORDER BY position').all(g.id) as { id: number; name: string }[])
      .filter(i => !sg || val(i.id, sg.id));
    if (!its.length) continue;
    rows.push({ h: 1, g });
    for (const i of its) { const [a, e] = span(val(i.id, dc.id)); rows.push({ g, name: i.name, a, e, ca: isClientStep(i.name) }); }
  }
  return ganttHTML(rows, localDay());
}

// the client page shows no project number ("1001 | Client | Project" -> "Client | Project")
const clientName = (n: string) => n.replace(/^\s*\d{3,}\s*\|\s*/, '');

export function shareRoutes(db: DB) {
  const r = Router();
  // public
  r.get('/share/:token', (req, res) => {
    const b = boardByToken(db, req.params.token);
    if (!b) return res.status(404).send('<!doctype html><meta charset="utf-8"><title>Link not found</title><p style="font-family:sans-serif;padding:30px">This link is not active.</p>');
    res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(clientName(b.name))} · Schedule</title><link rel="icon" href="/brand/mark.svg"><link rel="stylesheet" href="/fonts/montserrat.css"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/theme.css"></head>
<body class="share"><header><div class="logo">${brandHTML(getBranding(db))}</div><b style="font:900 22px var(--display)">${esc(clientName(b.name))}</b><small id="upd">Updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small></header>
<div id="g">${chart(db, b)}</div>
<script>setInterval(async()=>{try{const r=await fetch(location.pathname+'/chart',{cache:'no-store'});if(r.ok){document.getElementById('g').innerHTML=await r.text();document.getElementById('upd').textContent='Updated '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});}}catch(e){}},20000)</script>
</body></html>`);
  });
  r.get('/share/:token/chart', (req, res) => {
    const b = boardByToken(db, req.params.token);
    if (!b) return res.status(404).send('');
    res.type('html').send(chart(db, b));
  });
  // create (or reuse) the link: needs edit on the board
  r.post('/api/boards/:id/share', noKey, requireUser(), (req, res) => {
    const id = Number(req.params.id);
    if (!atLeast(boardLevel(db, req.user!, id), 'edit')) return res.status(403).json({ error: 'no edit access' });
    const row = db.prepare('SELECT meta FROM boards WHERE id = ?').get(id) as { meta: string } | undefined;
    if (!row) return res.status(404).json({ error: 'not found' });
    const meta = JSON.parse(row.meta || '{}');
    if (!meta.share) { meta.share = crypto.randomBytes(16).toString('hex'); db.prepare('UPDATE boards SET meta = ? WHERE id = ?').run(JSON.stringify(meta), id); }
    res.json({ url: `/share/${meta.share}` });
  });
  // stop it: the old link is dead at once, a new one gets a new key
  r.delete('/api/boards/:id/share', noKey, requireUser(), (req, res) => {
    const id = Number(req.params.id);
    if (!atLeast(boardLevel(db, req.user!, id), 'edit')) return res.status(403).json({ error: 'no edit access' });
    db.prepare("UPDATE boards SET meta = json_remove(meta, '$.share') WHERE id = ?").run(id);
    res.json({ ok: true });
  });
  return r;
}
