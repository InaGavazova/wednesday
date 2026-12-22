import { assertNotSeedingLive, openDb } from './db.js';
import { createApp } from './app.js';
import { seedWorkspaces } from './seed.js';
import { seedStructure } from './structure.js';
import { runTimed } from './automations.js';
import { needsSetup, setupCode } from './setup.js';
import { createUser } from './users.js';
import { createSchedule } from './schedules.js';
import { seedDemo } from './demo.js';
import { self } from './mcp-route.js';

try { process.loadEnvFile('.env'); } catch { /* no .env file: the defaults and the real environment are used */ }
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4000);
assertNotSeedingLive();
const db = openDb();
if (!db.prepare('SELECT 1 FROM workspaces').get()) seedWorkspaces(db);
seedStructure(db);

// Test-only accounts with known passwords (Playwright sets SEED_TEST_USERS=1 on its own test database).
if (process.env.SEED_TEST_USERS === '1' && needsSetup(db)) {
  const admin = createUser(db, { name: 'Test Admin', email: 'admin@test.local', role: 'admin', password: 'admin-pass-1', mustChange: false });
  const member = createUser(db, { name: 'Test Member', email: 'member@test.local', role: 'member', password: 'member-pass-1', mustChange: false });
  createSchedule(db, admin.id);
  createSchedule(db, member.id);
  seedDemo(db, admin.id);
  createUser(db, { name: 'New Person', email: 'new@test.local', role: 'member', password: 'first-pass-1' });
}

// Time-based automations: at start and every hour.
const timed = () => { try { runTimed(db); } catch (e) { console.error('Timed automations failed:', e); } };
timed();
setInterval(timed, 3600e3).unref();

const server = createApp(db).listen(port, host, () => {
  self.url = `http://${host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host.includes(':') ? `[${host}]` : host}:${port}`;
  // PUBLIC_URL: the address people use, when it is not the one the app listens on (a container, a reverse proxy).
  const url = process.env.PUBLIC_URL?.replace(/\/+$/, '') || `http://${host === '0.0.0.0' || host === '::' ? 'localhost' : host}:${port}`;
  console.log(`Wednesday is running on ${url}`);
  if (needsSetup(db)) console.log(`\nFirst run. Create the admin account here:\n  ${url}/#setup=${encodeURIComponent(setupCode())}\n(or open the app at its own address and enter the setup code: ${setupCode()})\n`);
});
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already used by another program. Choose another one: write PORT=4001 in the file .env and start again.`
    : e.code === 'EACCES' ? `This user may not open port ${port}. Choose one above 1023 in the file .env.` : e.message);
  process.exit(1);
});

// Asked to stop (Ctrl+C, systemd, docker): finish the running requests, close the database, leave.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => server.closeAllConnections(), 2000).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
