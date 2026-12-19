// Gantt chart markup, shared by the app (board view) and the public read-only client link (/share/:token).

export type GanttRow = { h?: 1; g: { name: string; color: string }; name?: string; a?: string | null; e?: string | null; ca?: boolean; int?: boolean };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fd = (d?: string | null) => (d ? `${MN[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}` : '');
/** every bar shows its dates, "1–3 Jan", "28 Dec – 3 Jan", "5 Jan". */
export function rangeLabel(a: string, e: string) {
  const da = +a.slice(8, 10), de = +e.slice(8, 10), ma = MN[+a.slice(5, 7) - 1], me = MN[+e.slice(5, 7) - 1];
  if (a === e) return `${da} ${ma}`;
  return a.slice(0, 7) === e.slice(0, 7) ? `${da}–${de} ${ma}` : `${da} ${ma} – ${de} ${me}`;
}
const t = (d: string) => Math.round(new Date(d + 'T00:00Z').getTime() / 864e5);

/** Client steps are the tasks whose name contains "client". */
export const isClientStep = (n: string) => /client/i.test(n);

/** Read a date / timeline cell value as [from, to]. */
export function span(x: any): [string | null, string | null] {
  if (!x) return [null, null];
  return typeof x === 'object' ? [x.from ?? null, x.to ?? x.from ?? null] : [x, x];
}

export function ganttHTML(rows: GanttRow[], today: string) {
  let mn = 1e9, mx = -1e9;
  for (const r of rows) if (!r.h && r.a) { mn = Math.min(mn, t(r.a)); mx = Math.max(mx, t(r.e ?? r.a)); }
  const td = t(today);
  if (mx < 0) { mn = td; mx = mn + 13; }
  mn -= 1; mx += 1;
  const W = 24, n = mx - mn + 1;
  let h = `<div class="gt"><div class="gr h"><div class="gl">${fd(new Date(mn * 864e5).toISOString().slice(0, 10))} to ${fd(new Date(mx * 864e5).toISOString().slice(0, 10))}</div><div class="gb" style="width:${n * W}px">${Array.from({ length: n }, (_, k) => { const dt = new Date((mn + k) * 864e5), wd = dt.getUTCDay(); return `<span style="${wd === 0 || wd === 6 ? 'opacity:.45' : ''}">${dt.getUTCDate()}</span>`; }).join('')}</div></div>`;
  for (const r of rows) {
    if (r.h) { h += `<div class="gr gh" style="--gc:${esc(r.g.color)}"><div class="gl">${esc(r.g.name)}</div><div class="gb" style="width:${n * W}px"></div></div>`; continue; }
    const e = r.e ?? r.a;
    h += `<div class="gr ${r.int ? 'gint' : ''}"><div class="gl" title="${esc(r.name)}">${r.ca ? '<span class="cat">CLIENT</span>' : ''}${r.int ? '<span class="itag">INTERNAL</span>' : ''}<span style="overflow:hidden;text-overflow:ellipsis">${esc(r.name)}</span></div><div class="gb" style="width:${n * W}px">${td >= mn && td <= mx ? `<i class="tdl" style="left:${(td - mn) * W + 11}px"></i>` : ''}${r.a ? `<span class="bar ${r.ca ? 'ca' : ''}" style="background:${esc(r.g.color)};left:${(t(r.a) - mn) * W + 2}px;width:${(t(e!) - t(r.a) + 1) * W - 4}px" title="${fd(r.a)} to ${fd(e)}"></span><span class="gd" style="left:${(t(e!) - mn + 1) * W + 4}px">${rangeLabel(r.a, e!)}</span>` : ''}</div></div>`;
  }
  return h + '</div>';
}
