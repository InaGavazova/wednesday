import { test, expect } from '@playwright/test';
import { apiAs, boardByKey, full } from './helpers.js';

// Undo on All Payments brings the exact values back (no USD -> EUR re-run)
test('Undo of Finalize and Status -> Written off restores Net Payment (EUR) exactly', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const ap = await boardByKey(a, 'allpay');
  const F = await full(a, ap.id);
  const C = (t: string) => F.columns.find((c: any) => c.title === t);
  for (const how of ['button', 'status']) {
    const { id } = await (await a.post(`/api/boards/${ap.id}/items`, { data: { group_id: F.groups[0].id, name: 'Undo pay ' + how } })).json();
    await a.put(`/api/items/${id}/values/${C('Gross Payment (USD)').id}`, { data: { value: 125 } });
    await a.put(`/api/items/${id}/values/${C('Net Payment (EUR)').id}`, { data: { value: 123 } });
    const out = how === 'button'
      ? await (await a.post(`/api/items/${id}/button/${C('Finalized').id}`)).json()
      : await (await a.put(`/api/items/${id}/values/${C('Status').id}`, { data: { value: C('Status').settings.labels.find((l: any) => l.label === 'Written off').id } })).json();
    expect(out.undo, how).toBeTruthy();
    expect((await a.post(`/api/undo/${out.undo}`)).ok()).toBe(true);
    const it = (await full(a, ap.id)).items.find((i: any) => i.id === id);
    expect(it.values[C('Net Payment (EUR)').id], how).toBe(123);
    expect(it.values[C('Gross Payment (USD)').id], how).toBe(125);
  }
});
