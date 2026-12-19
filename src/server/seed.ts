import type { DB } from './db.js';

/** Workspaces of a new installation. Rename, recolour, add or delete them in Admin > Workspaces.
 *  "projects", "team" and "archive" have built-in behaviour (see docs/ARCHITECTURE.md). */
export const WORKSPACES = [
  { key: 'projects', name: 'Projects', emoji: '🚀', color: '#FFE6D5' },
  { key: 'team', name: 'Team', emoji: '👋', color: '#FFF1C2' },
  { key: 'sales', name: 'Sales', emoji: '🤝', color: '#DDEBFF' },
  { key: 'finance', name: 'Finance', emoji: '💰', color: '#DFF5E7' },
  { key: 'marketing', name: 'Marketing', emoji: '📣', color: '#F3E3FF' },
  { key: 'archive', name: 'Archive', emoji: '📦', color: '#EFE6DA' },
];

export function seedWorkspaces(db: DB) {
  const ins = db.prepare('INSERT OR IGNORE INTO workspaces (key, name, emoji, color, position) VALUES (?, ?, ?, ?, ?)');
  WORKSPACES.forEach((w, i) => ins.run(w.key, w.name, w.emoji, w.color, i));
}

/** Default rights for a new team member: edit the whole Projects workspace. */
export function grantDefaultMemberRights(db: DB, userId: number) {
  const ws = db.prepare("SELECT id FROM workspaces WHERE key = 'projects'").get() as { id: number } | undefined;
  if (ws) db.prepare("INSERT OR IGNORE INTO permissions (user_id, workspace_id, board_id, level) VALUES (?, ?, NULL, 'edit')").run(userId, ws.id);
}
