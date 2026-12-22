// Opens the built desktop app and goes through a first run, like a new user:
// the setup form is filled in by itself, the admin account is made, the app closes cleanly and opens again with the data.
//   node --import tsx desktop/smoke.ts <path to the app's executable>
// Linux: desktop/release/linux-unpacked/wednesday (on a machine without a screen: xvfb-run).
// Not the AppImage: it is a wrapper, so the check of the Electron fuse cannot read it ("Could not find sentinel").
import { _electron, type ElectronApplication } from '@playwright/test';
import { FuseV1Options, getCurrentFuseWire } from '@electron/fuses'; // comes with electron-builder
const OFF = 48; // FuseState.DISABLE: the character '0' in the fuse wire
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exe = process.argv[2];
if (!exe) { console.error('Give the path of the app executable.'); process.exit(2); }
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-desktop-'));
// where Electron keeps the app's data (Linux: XDG_CONFIG_HOME/Wednesday); a fresh one, so this is a real first run
const env = { ...process.env, ...(process.platform === 'linux' ? { HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') } : {}) } as Record<string, string>;
// Linux follows XDG_CONFIG_HOME, so a fresh folder is used. Mac and Windows always use the real app folder:
// there this check runs only on a clean machine (GitHub Actions), and refuses to touch existing data.
const real = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Wednesday')
  : process.platform === 'win32' ? path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'Wednesday') : '';
if (real && fs.existsSync(real)) { console.error(`${real} exists already. Run this only on a machine without Wednesday data.`); process.exit(2); }
const dataDir = () => [path.join(home, '.config', 'Wednesday'), real].find(d => d && fs.existsSync(d))!;
const check = (ok: unknown, what: string) => { if (!ok) throw new Error('FAILED: ' + what); console.log('ok  ' + what); };
const launch = () => _electron.launch({ executablePath: exe, args: process.platform === 'linux' ? ['--no-sandbox'] : [], env, timeout: 60_000 });

async function main() {
  // the file:// switch is off in the built app (electron-builder.yml, electronFuses)
  const wire = await getCurrentFuseWire(process.platform === 'darwin' ? exe.replace(/(\.app)\/.*$/, '$1') : exe);
  check(wire[FuseV1Options.GrantFileProtocolExtraPrivileges] === OFF, 'file:// pages get no extra rights (Electron fuse off)');
  check(wire[FuseV1Options.RunAsNode] === OFF, 'the app cannot be started as plain Node (ELECTRON_RUN_AS_NODE fuse off)');
  check(wire[FuseV1Options.EnableNodeOptionsEnvironmentVariable] === OFF, 'NODE_OPTIONS is ignored (fuse off)');
  let app: ElectronApplication = await launch();
  let w = await app.firstWindow();
  const outside: string[] = [];
  w.on('request', r => { if (!/^(http:\/\/127\.0\.0\.1:\d+\/|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await w.waitForSelector('#setup', { timeout: 30_000 });
  check(w.url().startsWith('http://127.0.0.1:'), `the window shows the app on this computer (${w.url().split('#')[0]})`);
  check((await w.inputValue('#setup input[name=code]')).length > 10, 'the setup code is filled in by itself');
  await w.fill('#setup input[name=name]', 'Robin Example');
  await w.fill('#setup input[name=email]', 'robin@example.com');
  await w.fill('#setup input[name=password]', 'a-long-password-1');
  await w.click('#setup button[type=submit]');
  await w.waitForSelector('[data-testid=who]', { timeout: 30_000 });
  check(await w.textContent('[data-testid=who]') === 'Robin Example', 'the admin account is made and logged in');
  check(!w.url().includes('setup='), 'the setup code is gone from the address');
  const boards = await w.evaluate(async () => (await (await fetch('/api/workspaces')).json()).workspaces.flatMap((x: any) => x.boards).length);
  check(boards > 0, `the example content is there (${boards} boards)`);
  // an outside link must not open inside the app window
  await w.evaluate(() => { const a = document.createElement('a'); a.href = 'https://example.com/'; a.target = '_blank'; document.body.append(a); a.click(); });
  await new Promise(r => setTimeout(r, 500));
  check(app.windows().length === 1, 'an outside link does not open a window in the app');
  // Connect Claude Desktop: Wednesday.mcpb lands in Downloads by itself, with no Save window (twice: no overwrite)
  const downloads = await app.evaluate(({ app }) => app.getPath('downloads')); // the system's Downloads (on Linux without one: the home folder)
  await w.click('[data-testid=who]');
  await w.click('[data-testid=connect-desktop]', { timeout: 15_000 });
  await w.waitForSelector('[data-testid=key-desktop]', { timeout: 15_000 });
  // the second time it first asks whether to delete the old Claude Desktop key (ticked); Continue deletes it and makes a new one
  await w.click('[data-testid=connect-desktop]');
  await w.click('[data-testid=desktop-go]', { timeout: 15_000 });
  await w.waitForFunction(() => document.querySelectorAll('.keyt tbody tr').length === 1 && !document.querySelector('[data-testid=desktop-ask]'), null, { timeout: 15_000 });
  check(true, 'connecting again asks first, and Continue leaves one Claude Desktop key');
  const files = async () => { for (let i = 0; i < 50; i++) { const f = fs.existsSync(downloads) ? fs.readdirSync(downloads).filter(n => /^Wednesday( \(\d+\))?\.mcpb$/.test(n)) : []; if (f.length >= 2) return f; await new Promise(r => setTimeout(r, 200)); } return fs.existsSync(downloads) ? fs.readdirSync(downloads) : []; };
  const got = await files();
  check(got.includes('Wednesday.mcpb') && got.includes('Wednesday (2).mcpb'), `Wednesday.mcpb is saved in Downloads by itself, without overwriting (${got.join(', ')})`);
  check(fs.readFileSync(path.join(downloads, 'Wednesday.mcpb')).toString('latin1').includes('"WEDNESDAY_URL": "http://127.0.0.1:'), 'the extension points to the app on this computer');
  if (process.platform !== 'linux') for (const f of ['Wednesday.mcpb', 'Wednesday (2).mcpb']) fs.rmSync(path.join(downloads, f), { force: true });
  const asked = [...outside];
  // even when a page tries, nothing comes from another site or from file://
  const tries = await w.evaluate(async () => Promise.all(['https://fonts.googleapis.com/css2?family=Montserrat', 'https://example.com/x.js', 'file:///etc/hosts']
    .map(u => fetch(u, { mode: 'no-cors' }).then(() => 'loaded ' + u, () => ''))));
  check(!tries.join(''), `requests to Google, other sites and file:// are blocked${tries.join('') ? ': ' + tries.join(' ') : ''}`);
  await app.close();
  outside.length = 0; outside.push(...asked);
  check(!outside.length, `the window asked no other site${outside.length ? ': ' + outside.join(', ') : ''}`);
  // Chromium makes the folder anyway; a downloaded dictionary would be a .bdic file in it, fetched from Google
  const dict = path.join(dataDir(), 'Dictionaries');
  check(!fs.existsSync(dict) || !fs.readdirSync(dict).length, 'no spell-check dictionary was downloaded (that would be a request to Google)');
  const db = path.join(dataDir(), 'data', 'wednesday.db');
  check(fs.existsSync(db), `the data is in the app folder on this computer (${path.relative(home, db)})`);
  check(!fs.existsSync(db + '-wal') || fs.statSync(db + '-wal').size === 0, 'the database was closed properly');
  check(fs.readFileSync(path.join(dataDir(), 'port.txt'), 'utf8').trim() !== '', 'the port is kept for next time');

  app = await launch();
  w = await app.firstWindow();
  await w.waitForSelector('[data-testid=who], #login', { timeout: 30_000 });
  check(await w.isVisible('[data-testid=who]'), 'after opening again: still logged in, no setup form');
  const again = await w.evaluate(async () => (await (await fetch('/api/workspaces')).json()).workspaces.flatMap((x: any) => x.boards).length);
  check(again === boards, 'after opening again: the same data');
  await app.close();
  fs.rmSync(home, { recursive: true, force: true });
  console.log('desktop app: all checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
