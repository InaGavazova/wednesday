import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// What must never reach a public repository: keys, tokens, real email addresses, databases.
const SKIP = new Set(['node_modules', 'data', 'test-results', 'playwright-report', '.git']);
const BUILT = new Set(['desktop/release', 'desktop/dist', 'preview/dist']); // made by npm run desktop, not in git
const all = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => SKIP.has(f.name) || BUILT.has(path.join(d, f.name)) ? [] : f.isDirectory() ? all(path.join(d, f.name)) : [path.join(d, f.name)]);
const TEXT = /\.(ts|mjs|js|json|css|html|md|yml|yaml|service|svg|txt|example)$|LICENSE$|Dockerfile$|\.gitignore$|\.dockerignore$/;
const BAD: [string, RegExp][] = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['access token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|xox[abpr]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|eyJ[\w-]{20,}\.[\w-]{20,}\.)/],
  ['home folder', /\/home\/(?!wednesday\b)\w+/],
];

test('no secrets, real addresses or data files in the project', () => {
  const found: string[] = [];
  for (const f of all('.')) {
    if (/\.(db|sqlite|pem|key)(-\w+)?$|(^|\/)\.env$/.test(f) && f !== '.env') found.push(`${f}: data or key file`);
    if (!TEXT.test(f) || f === 'public/app.js' || f === 'package-lock.json') continue;
    const s = fs.readFileSync(f, 'utf8');
    for (const [what, rx] of BAD) if (rx.test(s)) found.push(`${f}: ${what}`);
    for (const [mail] of s.matchAll(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g))
      if (!/@([\w-]+\.)?(example\.(com|org)|test\.local|x\.x|\d)/.test(mail) && !/^git@github\.com$/.test(mail)) found.push(`${f}: ${mail}`);
  }
  expect(found).toEqual([]);
});

test('the npm scripts people run need no Unix shell', () => {
  // npm uses cmd.exe on Windows: no NAME=value in front of a command, no single quotes, no Unix tools
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
  for (const n of ['build', 'start', 'backup', 'reset-password']) {
    expect(scripts[n], n).not.toMatch(/'|\$|;/);
    for (const c of scripts[n].split('&&')) expect(c.trim(), n).toMatch(/^(node|npm run|esbuild) /);
  }
});

test('cells are stored in one place only, the one that checks files', () => {
  const writers = all('src/server').filter(f => /(INSERT[^;]*?INTO|REPLACE[^;]*?INTO|UPDATE)\s+item_values/i.test(fs.readFileSync(f, 'utf8')));
  expect(writers).toEqual([path.join('src', 'server', 'values.ts')]);
});
