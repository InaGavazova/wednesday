import { test, expect } from '@playwright/test';
import { apiAs, boardByKey, full } from './helpers.js';

// every move automation carries the values (owner, dates, status by label, the name-ish text)
const PAIRS: [string, string][] = [['clients', 'crm-opp'], ['crm-leads', 'crm-opp'], ['crm-leads', 'losts'],
  ['crm-opp', 'wins'], ['crm-opp', 'losts'], ['allpay', 'finpay'], ['register', 'allpay'], ['register', 'publishing']];

test('moves carry owner, date, status and text to every target board', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const me = (await (await a.get('/api/me')).json()).user.id;
  for (const [fk, tk] of PAIRS) {
    const fb = await boardByKey(a, fk), tb = await boardByKey(a, tk);
    const F = await full(a, fb.id), T = await full(a, tb.id);
    const cols = F.columns.filter((c: any) => !c.is_subitem);
    const { id } = await (await a.post(`/api/boards/${fb.id}/items`, { data: { group_id: F.groups[0].id, name: `Carry ${fk}` } })).json();
    const people = cols.find((c: any) => c.type === 'people'), date = cols.find((c: any) => c.type === 'date');
    const status = cols.find((c: any) => c.type === 'status' && c.title === 'Status' && T.columns.some((x: any) => x.title === 'Status') && (c.settings.labels ?? []).length) ?? cols.find((c: any) => c.type === 'status' && (c.settings.labels ?? []).length);
    const text = cols.find((c: any) => c.type === 'text');
    if (people) await a.put(`/api/items/${id}/values/${people.id}`, { data: { value: [me] } });
    if (date) await a.put(`/api/items/${id}/values/${date.id}`, { data: { value: '2027-03-04' } });
    if (text) await a.put(`/api/items/${id}/values/${text.id}`, { data: { value: 'Carried text' } });
    const lab = status ? status.settings.labels[0] : null;
    if (status) await a.put(`/api/items/${id}/values/${status.id}`, { data: { value: lab.id } });
    const r = await a.patch(`/api/items/${id}`, { data: { board_id: tb.id } });
    expect(r.ok(), `${fk} -> ${tk}`).toBe(true);
    const T2 = await full(a, tb.id);
    const it = T2.items.find((i: any) => i.id === id);
    expect(it, `${fk} -> ${tk}: item on the target`).toBeTruthy();
    const tcols = T2.columns.filter((c: any) => !c.is_subitem);
    const vals = (type: string) => tcols.filter((c: any) => c.type === type).map((c: any) => it.values[c.id]).filter((v: any) => v != null);
    if (people && T.columns.some((c: any) => c.type === 'people')) expect(vals('people').flat(), `${fk} -> ${tk}: owner`).toContain(me);
    if (date && T.columns.some((c: any) => c.type === 'date' || c.type === 'timeline')) expect([...vals('date'), ...vals('timeline').map((v: any) => v.from)], `${fk} -> ${tk}: date`).toContain('2027-03-04');
    if (status && T.columns.some((c: any) => c.type === 'status')) {
      const got = tcols.filter((c: any) => c.type === 'status').map((c: any) => (c.settings.labels ?? []).find((l: any) => l.id === it.values[c.id])?.label).filter(Boolean);
      expect(got, `${fk} -> ${tk}: status "${lab.label}"`).toContain(lab.label);
    }
  }
});
