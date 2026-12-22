// Draws the app icon of the desktop app (desktop/build/icon.png) from the Wednesday mark.
// Run it after the mark changes: node --import tsx scripts/desktop-icon.ts
import { chromium } from '@playwright/test';
import { MARK } from '../src/server/branding.js';

async function main() {
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
// macOS wants some room around the shape; Windows and Linux are fine with it too
await p.setContent(`<html><body style="margin:0;background:transparent;display:grid;place-items:center;height:1024px">${MARK.replace('<svg ', '<svg width="824" height="824" ')}</body></html>`);
await p.screenshot({ path: 'desktop/build/icon.png', omitBackground: true });
await b.close();
console.log('desktop/build/icon.png');
}
void main();
