import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

// Users ⋯ menu: Edit name + email, Deactivate (gone from pickers, history kept), Delete (confirmed, only without items)
test('Users: edit, deactivate and delete a person', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const mk = async (name: string, email: string) => (await (await a.post('/api/users', { data: { name, email } })).json()).id as number;
  const t1 = await mk('Temp Person', 'temp1@test.local');
  const t2 = await mk('Busy Person', 'busy@test.local');
  // Busy Person owns an item, so Delete is refused
  const bid = await newBoard(a, 'marketing', 'Users test');
  const f = await full(a, bid);
  const pc = f.columns.find((c: any) => c.type === 'people') ?? await (await a.post(`/api/boards/${bid}/columns`, { data: { title: 'Owner', type: 'people' } })).json();
  const { id: iid } = await (await a.post(`/api/boards/${bid}/items`, { data: { group_id: f.groups[0].id, name: 'Owned' } })).json();
  await a.put(`/api/items/${iid}/values/${pc.id}`, { data: { value: [t2] } });
  await loginOk(page);
  await page.goto('/#pg-users');
  // Invite: Team is a fixed "Edit · everyone" row, nothing to click
  await page.locator('[data-a=invopen]').click();
  await expect(page.locator('#pop [data-testid=inv-team]')).toContainText('Edit · everyone');
  await expect(page.locator('#pop [data-testid=inv-team] [data-a=invlvl]')).toHaveCount(0);
  await page.locator('#pop [data-a=lecancel]').first().click();
  // edit
  await page.locator(`tr[data-u="${t1}"] [data-a=umenu]`).click();
  await page.locator('#pop [data-a=uedit]').click();
  await page.locator('#ue-name').fill('Temp Renamed');
  await page.locator('#ue-email').fill('renamed@test.local');
  await page.locator('#pop [data-a=ueditok]').click();
  await expect(page.locator(`tr[data-u="${t1}"]`)).toContainText('Temp Renamed');
  await expect(page.locator(`tr[data-u="${t1}"]`)).toContainText('renamed@test.local');
  // a duplicate email is refused
  expect((await a.patch(`/api/users/${t1}`, { data: { email: 'busy@test.local' } })).status()).toBe(409);
  // delete refused for Busy, then deactivate
  expect((await a.delete(`/api/users/${t2}`)).status()).toBe(409);
  await page.locator(`tr[data-u="${t2}"] [data-a=umenu]`).click();
  await page.locator('#pop [data-a=udeact]').click();
  await page.locator('#pop [data-a=pcok]').or(page.locator('#pop .btn', { hasText: 'Deactivate' })).first().click();
  await expect(page.locator(`tr[data-u="${t2}"]`)).toHaveClass(/uoff/);
  const users = (await (await a.get('/api/users')).json()).users;
  expect(users.find((u: any) => u.id === t2).active).toBeFalsy();
  // history kept: the item still has Busy as owner
  expect((await full(a, bid)).items.find((i: any) => i.id === iid).values[pc.id]).toEqual([t2]);
  // gone from the people picker
  await page.goto(`/#b${bid}`);
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  await page.locator(`tr[data-i="${iid}"] td[data-c="${pc.id}"]`).click();
  await expect(page.locator('#pop [data-a=pick]', { hasText: 'Busy Person' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // delete Temp (no items) with confirmation
  await page.goto('/#pg-users');
  await page.locator(`tr[data-u="${t1}"] [data-a=umenu]`).click();
  await page.locator('#pop [data-a=udel]').click();
  await page.locator('#pop .btn', { hasText: 'Delete' }).first().click();
  await expect(page.locator(`tr[data-u="${t1}"]`)).toHaveCount(0);
});
