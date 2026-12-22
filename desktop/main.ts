// Wednesday as a desktop app (Mac, Windows, Linux): the normal server runs inside the app, on this computer only,
// and a window shows it. The data stays in the app's own folder on this computer:
//   Mac      ~/Library/Application Support/Wednesday/data
//   Windows  %APPDATA%\Wednesday\data
//   Linux    ~/.config/Wednesday/data
// No account anywhere, no server, no Docker. Built by electron-builder (electron-builder.yml).
import { app, BrowserWindow, dialog, session, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const PREFERRED = 4000; // the same address as the other ways to install, so an AI agent (docs/MCP.md) finds it at 127.0.0.1:4000

if (!app.requestSingleInstanceLock()) app.quit();
else start();

function start() {
  let win: BrowserWindow | null = null;
  let url = '';
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(async () => {
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/'); // never Google, even if something turns it on
    // the window loads only the app on this computer: no fonts, scripts or files from Google or any other site, and no file://
    session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !allowed(d.url) }));
    // downloads (Wednesday.mcpb, exports, files) go straight to Downloads, like in a browser, without a Save window;
    // when one is done, the folder opens with the file selected, ready to double-click
    session.defaultSession.on('will-download', (_e, item) => {
      const file = freeName(app.getPath('downloads'), item.getFilename());
      item.setSavePath(file);
      item.once('done', (_d, state) => { if (state === 'completed') shell.showItemInFolder(file); });
    });
    const data = path.join(app.getPath('userData'), 'data');
    fs.mkdirSync(data, { recursive: true });
    const port = await choosePort(path.join(app.getPath('userData'), 'port.txt'));
    // the server reads these when it starts, exactly like the other ways to install
    Object.assign(process.env, {
      DB_FILE: path.join(data, 'wednesday.db'),
      UPLOAD_DIR: path.join(data, 'uploads'),
      HOST: '127.0.0.1',
      PORT: String(port),
      COOKIE_SECURE: '0',
      // a new code each time: the first window fills it in, nobody has to read a log
      SETUP_CODE: crypto.randomBytes(12).toString('base64url'),
    });
    process.chdir(path.join(__dirname, '..', '..')); // the app's folder (desktop/dist/..): the server finds public/ from here
    try { require(path.join(__dirname, 'server.cjs')); } // bundled next to this file
    catch (e) { dialog.showErrorBox('Wednesday', `Wednesday could not start: ${(e as Error).message}`); app.exit(1); return; }
    url = `http://127.0.0.1:${port}`;
    if (!(await ready(url))) {
      dialog.showErrorBox('Wednesday', `Wednesday could not start. Another program may be using port ${port}. Close it, or delete the file port.txt in ${app.getPath('userData')}, and open Wednesday again.`);
      app.exit(1);
      return;
    }
    win = open(`${url}/#setup=${encodeURIComponent(process.env.SETUP_CODE!)}`);
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) win = open(url + '/'); });
  }).catch(e => { dialog.showErrorBox('Wednesday', `Wednesday could not start: ${(e as Error).message}`); app.exit(1); });

  function allowed(u: string) {
    return (!!url && (u === url || u.startsWith(url + '/'))) || /^(data|blob|devtools):/.test(u);
  }

  function open(address: string) {
    const w = new BrowserWindow({
      width: 1400, height: 900, minWidth: 900, minHeight: 600, show: false,
      title: 'Wednesday', backgroundColor: '#FFF8E7',
      // no spell checking: Chromium would download its dictionaries from Google, and the app talks to nobody
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, webSecurity: true, allowRunningInsecureContent: false },
    });
    w.once('ready-to-show', () => w.show());
    // the app's own pages stay in the window; every other link opens in the normal browser
    const own = (u: string) => u === url || u.startsWith(url + '/');
    w.webContents.setWindowOpenHandler(({ url: u }) => {
      if (own(u)) return { action: 'allow' };
      if (/^(https?|mailto):/.test(u)) void shell.openExternal(u);
      return { action: 'deny' };
    });
    w.webContents.on('will-navigate', (e, u) => { if (!own(u)) { e.preventDefault(); if (/^(https?|mailto):/.test(u)) void shell.openExternal(u); } });
    void w.loadURL(address);
    return w;
  }

  app.on('window-all-closed', () => app.quit());
  // close the database properly: the server stops on SIGTERM (src/server/index.ts) and then ends the app
  let stopping = false;
  app.on('before-quit', e => {
    if (stopping || !url) return;
    stopping = true;
    e.preventDefault();
    process.emit('SIGTERM');
  });
}

/** "Wednesday.mcpb", or "Wednesday (2).mcpb" when that is taken: never overwrite a file. */
function freeName(dir: string, name: string) {
  const base = path.basename(name) || 'download', ext = path.extname(base), stem = base.slice(0, base.length - ext.length);
  for (let n = 1; ; n++) {
    const p = path.join(dir, n === 1 ? base : `${stem} (${n})${ext}`);
    if (!fs.existsSync(p)) return p;
  }
}

/** The port of last time, or 4000, or any free one; kept so the address stays the same. */
async function choosePort(file: string) {
  const saved = Number(fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '');
  for (const p of [saved, PREFERRED].filter(Boolean)) if (await free(p)) return keep(p);
  return keep(await free(0) as number);
  function keep(p: number) { fs.writeFileSync(file, String(p)); return p; }
}
function free(port: number) {
  return new Promise<number | false>(done => {
    const s = net.createServer().once('error', () => done(false)).listen(port, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => done(p));
    });
  });
}
async function ready(url: string) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url + '/api/health')).ok) return true; } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
}
