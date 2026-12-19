// Translation helper. Collects every text of the app from the source code.
//   npm run i18n            writes public/locales/_template.json and checks the translations
//   npm run i18n -- --check only checks (used by the tests)
import fs from 'node:fs';
import path from 'node:path';

const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? files(path.join(dir, f.name)) : f.name.endsWith('.ts') ? [path.join(dir, f.name)] : []);
const STR = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`;
const un = m => JSON.parse('"' + (m[0] ?? m[1]).replace(/\\'/g, "'").replace(/(?<!\\)"/g, '\\"') + '"');
const keys = new Set();
for (const f of files('src')) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(new RegExp(String.raw`\b_\(\s*(?:${STR})`, 'g'))) keys.add(un([m[1], m[2]]));
  for (const m of s.matchAll(new RegExp(String.raw`\b_n\([^'"]*?(?:${STR}),\s*(?:${STR})`, 'g'))) { keys.add(un([m[1], m[2]])); keys.add(un([m[3], m[4]])); }
  if (f.includes('server')) for (const m of s.matchAll(new RegExp(String.raw`\berror: (?:${STR})`, 'g'))) keys.add(un([m[1], m[2]]));
  for (const line of s.split('\n')) {
    if (line.endsWith('// i18n')) for (const m of line.matchAll(/'([^']+)'/g)) keys.add(m[1]);
    if (line.endsWith('// i18n-name')) keys.add(/name: '([^']+)'/.exec(line)[1]);
  }
}
const list = [...keys].filter(Boolean).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), 'en') || (a < b ? -1 : 1));
const template = JSON.stringify({ '@language': 'Name of the language, in that language', ...Object.fromEntries(list.map(k => [k, ''])) }, null, 1) + '\n';
const DIR = 'public/locales', T = path.join(DIR, '_template.json');
const check = process.argv.includes('--check');
let bad = 0;
if (check) { if (!fs.existsSync(T) || fs.readFileSync(T, 'utf8') !== template) { console.error('public/locales/_template.json is out of date: run "npm run i18n"'); bad++; } }
else fs.writeFileSync(T, template);
console.log(`${list.length} texts`);
for (const f of fs.readdirSync(DIR).filter(x => /^[a-z].*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const holes = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [k, v] of Object.entries(d)) {
    if (k === '@language' || !v) continue;
    const base = k.split('|')[0];
    if (!keys.has(base)) { console.error(`${f}: unknown text "${k}"`); bad++; }
    if (holes(base) !== holes(v)) { console.error(`${f}: the {placeholders} differ in "${k}"`); bad++; }
    for (const c of '<>"') if (v.includes(c) && !base.includes(c)) { console.error(`${f}: ${c} is not allowed in "${k}"`); bad++; }
  }
  console.log(`${f}: ${list.filter(k => d[k]).length} of ${list.length} translated`);
}
process.exit(bad ? 1 : 0);
