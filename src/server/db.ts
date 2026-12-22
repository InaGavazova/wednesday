import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Ordered list of schema migrations. Append only; never edit an applied one.
const MIGRATIONS: string[] = [
  // v1: the whole schema of the first public version
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY,
     name TEXT NOT NULL,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
     password_hash TEXT,
     must_change_password INTEGER NOT NULL DEFAULT 1,
     temp_password_at TEXT,
     active INTEGER NOT NULL DEFAULT 1,
     photo TEXT,
     department TEXT NOT NULL DEFAULT '',
     job TEXT NOT NULL DEFAULT '',
     kind TEXT NOT NULL DEFAULT 'person',
     prefs TEXT NOT NULL DEFAULT '{}',
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE sessions (
     token TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE workspaces (
     id INTEGER PRIMARY KEY,
     key TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     emoji TEXT NOT NULL DEFAULT '',
     color TEXT NOT NULL DEFAULT '#FFE08A',
     position INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE folders (
     id INTEGER PRIMARY KEY,
     workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     position INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE boards (
     id INTEGER PRIMARY KEY,
     workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
     key TEXT,
     kind TEXT NOT NULL DEFAULT 'board',
     name TEXT NOT NULL,
     description TEXT NOT NULL DEFAULT '',
     term TEXT NOT NULL DEFAULT 'item',
     views TEXT NOT NULL DEFAULT '[{"n":"Main table","t":"table"}]',
     automations TEXT NOT NULL DEFAULT '[]',
     meta TEXT NOT NULL DEFAULT '{}',
     archived INTEGER NOT NULL DEFAULT 0,
     position INTEGER NOT NULL DEFAULT 0,
     created_by INTEGER REFERENCES users(id),
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE UNIQUE INDEX boards_key ON boards(key) WHERE key IS NOT NULL;
   CREATE TABLE permissions (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     board_id INTEGER REFERENCES boards(id) ON DELETE CASCADE,
     level TEXT NOT NULL CHECK (level IN ('view','edit')),
     UNIQUE (user_id, workspace_id, board_id)
   );
   CREATE TABLE groups (
     id INTEGER PRIMARY KEY,
     board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     color TEXT NOT NULL DEFAULT '#579BFC',
     position INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE columns (
     id INTEGER PRIMARY KEY,
     board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
     title TEXT NOT NULL,
     type TEXT NOT NULL,
     settings TEXT NOT NULL DEFAULT '{}',
     position INTEGER NOT NULL DEFAULT 0,
     width INTEGER NOT NULL DEFAULT 140,
     is_subitem INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE items (
     id INTEGER PRIMARY KEY,
     board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
     group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
     parent_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     position REAL NOT NULL DEFAULT 0,
     archived INTEGER NOT NULL DEFAULT 0,
     created_by INTEGER REFERENCES users(id),
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX items_board ON items(board_id, group_id, position);
   CREATE TABLE item_values (
     item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
     column_id INTEGER NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
     value TEXT NOT NULL,
     PRIMARY KEY (item_id, column_id)
   );
   CREATE TABLE activity (
     id INTEGER PRIMARY KEY,
     board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
     item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
     user_id INTEGER REFERENCES users(id),
     action TEXT NOT NULL,
     detail TEXT NOT NULL DEFAULT '{}',
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX activity_item ON activity(item_id, id);
   CREATE INDEX activity_board ON activity(board_id, id);
   CREATE TABLE updates (
     id INTEGER PRIMARY KEY,
     item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
     parent_id INTEGER REFERENCES updates(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL REFERENCES users(id),
     body TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX updates_item ON updates(item_id, id);
   CREATE TABLE update_likes (
     update_id INTEGER NOT NULL REFERENCES updates(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     PRIMARY KEY (update_id, user_id)
   );
   CREATE TABLE notifications (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     from_user_id INTEGER REFERENCES users(id),
     kind TEXT NOT NULL,
     board_id INTEGER REFERENCES boards(id) ON DELETE CASCADE,
     item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
     text TEXT NOT NULL DEFAULT '',
     read INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX notifications_user ON notifications(user_id, read, id);`,
  // v2: bug reports
  `CREATE TABLE bugs (
     id INTEGER PRIMARY KEY,
     user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     text TEXT NOT NULL DEFAULT '',
     files TEXT NOT NULL DEFAULT '[]',
     status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','progress','fixed')),
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE bug_replies (
     id INTEGER PRIMARY KEY,
     bug_id INTEGER NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
     user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     text TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX bug_replies_bug ON bug_replies(bug_id, id);`,
  // v3: personal API keys for AI agents (MCP), stored as hashes, and what was done with them
  `CREATE TABLE api_keys (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     hash TEXT NOT NULL UNIQUE,
     prefix TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     last_used_at TEXT
   );
   CREATE TABLE api_log (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     key_id INTEGER REFERENCES api_keys(id) ON DELETE SET NULL,
     key_name TEXT NOT NULL,
     method TEXT NOT NULL,
     path TEXT NOT NULL,
     status INTEGER NOT NULL,
     at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX api_log_user ON api_log(user_id, id);`,
];

export type DB = DatabaseSync;

const LIVE_DB = () => path.resolve('data/wednesday.db');
/** Known test passwords must never reach the live data. */
export function assertNotSeedingLive() {
  if (process.env.SEED_TEST_USERS !== '1') return;
  const real = (f: string) => { try { return fs.realpathSync(f); } catch { return path.resolve(f); } };
  if (!process.env.DB_FILE || real(process.env.DB_FILE) === real(LIVE_DB())) {
    console.error('Refusing to start: SEED_TEST_USERS=1 with the live database. Set DB_FILE to a test database.');
    process.exit(1);
  }
}

export function openDb(file = process.env.DB_FILE || LIVE_DB()): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

function migrate(db: DB) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
  let v = row?.version ?? 0;
  if (!row) db.prepare('INSERT INTO schema_version (version) VALUES (0)').run();
  for (; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.prepare('UPDATE schema_version SET version = ?').run(v + 1);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}
