import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard } from './helpers.js';

test('Sidebar: drag a board to reorder it and drop it on a folder', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const one = await newBoard(a, 'marketing', 'Drag one');
  const two = await newBoard(a, 'marketing', 'Drag two');
  await loginOk(page);
  await page.goto(`/#b${two}`);
  const side = page.locator('.side');
  const rowOf = (id: number) => side.locator(`.nrow[data-bid="${id}"]`);
  await rowOf(two).dragTo(rowOf(one));
  await expect.poll(async () => {
    const ids = await side.locator('.nrow[data-bid]').evaluateAll(els => els.map(e => Number((e as HTMLElement).dataset.bid)));
    return ids.indexOf(two) < ids.indexOf(one);
  }).toBe(true);
  const fold = side.locator('.fold[data-fid]').first();
  if (await fold.count()) {
    const fid = Number(await fold.getAttribute('data-fid'));
    await rowOf(one).dragTo(fold);
    await expect.poll(async () => Number(await rowOf(one).getAttribute('data-fid'))).toBe(fid);
  }
});
