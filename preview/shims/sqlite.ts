// node:sqlite's DatabaseSync on top of sql.js (SQLite compiled for the browser). The database lives in memory only.
type SqlJs = { Database: new () => any };
let SQL: SqlJs | null = null;
export function useSqlJs(s: SqlJs) { SQL = s; }

const arg = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'bigint' ? Number(v) : v === undefined ? null : v);
class StatementSync {
  constructor(private db: any, private sql: string) {}
  private with<T>(params: unknown[], fn: (s: any) => T): T {
    const s = this.db.prepare(this.sql);
    try { if (params.length) s.bind(params.map(arg)); return fn(s); } finally { s.free(); }
  }
  get(...p: unknown[]) { return this.with(p, s => (s.step() ? s.getAsObject() : undefined)); }
  all(...p: unknown[]) { return this.with(p, s => { const rows = []; while (s.step()) rows.push(s.getAsObject()); return rows; }); }
  run(...p: unknown[]) {
    this.with(p, s => { while (s.step()) { /* a statement that returns rows (RETURNING) */ } });
    const changes = this.db.getRowsModified();
    return { changes, lastInsertRowid: this.db.exec('SELECT last_insert_rowid()')[0].values[0][0] as number };
  }
}
export class DatabaseSync {
  private db: any;
  constructor(_file?: string) { if (!SQL) throw new Error('sql.js is not loaded'); this.db = new SQL.Database(); }
  exec(sql: string) { this.db.exec(sql); }
  prepare(sql: string) { return new StatementSync(this.db, sql); }
  close() { this.db.close(); }
}
