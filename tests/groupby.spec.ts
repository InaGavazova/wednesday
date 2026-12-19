import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

// Toolbar "Group by": rows grouped by a column's value; saved with the view (Sort and Hide are kept too)
test('Group by status, saved with the view; Sort survives a reload', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Group by test');
  const f = await full(a, id);
  const st = f.columns.find((c: any) => c.type === 'status');
  const labels = st.settings.labels;
  const mk = async (name: string, lid: number | null) => {
    const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name } })).json();
    if (lid != null) await a.put(`/api/items/${iid}/values/${st.id}`, { data: { value: lid } });
  };
  await mk('Alpha', labels[0].id); await mk('Beta', labels[1].id); await mk('Gamma', labels[0].id); await mk('Delta', null);
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  await page.locator('[data-a=vgroup]').click();
  await page.locator(`#pop [data-a=vgroupok][data-c="${st.id}"]`).click();
  await expect(page.locator('[data-a=vgroup]')).toContainText(st.title);
  const sec = page.locator('section.grp', { hasText: labels[0].label || 'Blank' }).first();
  await expect(sec.locator('tr[data-i]')).toHaveCount(2);
  await expect(page.locator('section.grp', { hasText: 'No value' }).locator('tr[data-i]')).toHaveCount(1);
  await expect(page.locator('[data-a=gadd]')).toHaveCount(0);
  // sort by name descending, then reload: both stay
  await page.locator('[data-a=vsort]').click();
  await page.locator('#pop .srow', { hasText: 'Name' }).or(page.locator('#pop .srow').first()).first().locator('[data-a=vsortok]').last().click();
  await page.reload();
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  await expect(page.locator('[data-a=vgroup]')).toHaveClass(/on/);
  await expect(page.locator('[data-a=vsort]')).toHaveClass(/on/);
  const v = (await full(a, id)).board.views.find((x: any) => x.t === 'table');
  expect(v.groupBy).toBe(st.id);
  expect(v.sort).toBeTruthy();
  // back to board groups
  await page.locator('[data-a=vgroup]').click();
  await page.locator('#pop [data-a=vgroupok][data-c=""]').click();
  await expect(page.locator('section.grp', { hasText: 'No value' })).toHaveCount(0);
});
