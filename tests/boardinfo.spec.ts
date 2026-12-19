import { test, expect } from '@playwright/test';
import { loginOk, login, apiAs, newBoard, full, boardByKey } from './helpers.js';

// the board description is hidden; the chevron by the title opens it with the board info
test('description popover: hidden by default, See more past 6 lines, editable, owner and creator, closes', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Info test');
  const long = Array.from({ length: 9 }, (_, i) => `Step ${i + 1}`).join('\n');
  await a.patch(`/api/boards/${id}`, { data: { description: long } });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await expect(page.locator('h1')).toContainText('Info test');
  await expect(page.locator('[data-f=bdesc]')).toHaveCount(0);
  const chev = page.locator('h1 [data-a=binfo]'), pop = page.locator('#pop'), desc = pop.locator('[data-f=bdesc]');
  await chev.click();
  await expect(pop.locator('h2')).toHaveText('Info test');
  await expect(pop.getByTestId('binfo-owner')).toContainText('Test Admin');
  await expect(pop.getByTestId('binfo-created')).toContainText('Test Admin');
  await expect(pop.getByTestId('binfo-created').locator('small')).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  // 6 lines, then See more
  const h = async () => (await desc.boundingBox())!.height;
  const short = await h();
  await pop.locator('[data-a=bmore]').click();
  expect(await h()).toBeGreaterThan(short + 40);
  await expect(pop).toBeVisible();
  // Shift+Enter keeps the line break, Esc saves and closes
  await desc.fill('Line one');
  await desc.press('End');
  await desc.press('Shift+Enter');
  await desc.pressSequentially('Line two');
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect.poll(async () => (await full(a, id)).board.description).toBe('Line one\nLine two');
  // a short text has no See more; an outside click closes
  await chev.click();
  await expect(desc).toContainText('Line two');
  await expect(pop.locator('[data-a=bmore]')).toBeHidden();
  await page.mouse.click(900, 700);
  await expect(pop).toBeHidden();
});

test('a view-only board shows the description but does not let it be edited', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const me = (await (await m.get('/api/me')).json()).user;
  const b = await boardByKey(a, 's-u1');
  const ws = (await (await a.get('/api/workspaces')).json()).workspaces.find((w: any) => w.boards.some((x: any) => x.id === b.id));
  await a.put('/api/permissions', { data: { user_id: me.id, workspace_id: ws.id, board_id: b.id, level: 'view' } });
  await login(page, 'member@test.local', 'member-pass-1');
  await expect(page.locator('.side')).toBeVisible();
  await page.goto(`/#b${b.id}`);
  await page.locator('h1 [data-a=binfo]').click();
  await expect(page.locator('#pop [data-f=bdesc]')).not.toHaveAttribute('contenteditable');
  await expect(page.locator('#pop [data-testid=binfo-owner]')).toContainText('Test Admin');
});
