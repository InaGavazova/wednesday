import type { DB } from './db.js';
import type { User } from './auth.js';

export type Level = 'none' | 'view' | 'edit';
const rank = { none: 0, view: 1, edit: 2 } as const;

/** Access to a whole workspace: only a workspace-wide grant (board_id NULL) counts. */
export function workspaceLevel(db: DB, user: User, workspaceId: number): Level {
  if (user.role === 'admin') return 'edit';
  const r = db.prepare('SELECT level FROM permissions WHERE user_id = ? AND workspace_id = ? AND board_id IS NULL').get(user.id, workspaceId) as { level: Level } | undefined;
  return r?.level ?? 'none';
}

/** Access to a board: the best of the workspace-wide grant and a board-specific grant, plus two built-in rules:
 *  - every member (not agents) edits the boards of the "team" workspace;
 *  - a personal schedule is edited by its owner and by admins; everybody else gets at most "view". */
export function boardLevel(db: DB, user: User, boardId: number): Level {
  if (user.role === 'admin') return 'edit';
  const rows = db.prepare(`SELECT p.level FROM permissions p JOIN boards b ON b.workspace_id = p.workspace_id
    WHERE p.user_id = ? AND b.id = ? AND (p.board_id IS NULL OR p.board_id = b.id)`).all(user.id, boardId) as { level: Level }[];
  const lv = rows.reduce<Level>((best, r) => (rank[r.level] > rank[best] ? r.level : best), 'none');
  const b = db.prepare('SELECT b.key, b.meta, w.key AS ws FROM boards b JOIN workspaces w ON w.id = b.workspace_id WHERE b.id = ?').get(boardId) as { key: string | null; meta: string; ws: string } | undefined;
  if (b?.ws === 'team' && user.kind !== 'agent') return 'edit';
  if (b?.key?.startsWith('s-')) {
    if (JSON.parse(b.meta || '{}').person === user.id) return 'edit';
    if (lv === 'edit') return 'view';
  }
  return lv;
}

/** Can the user see the workspace at all (whole workspace or at least one board in it)? */
export function visibleWorkspaceIds(db: DB, user: User): Set<number> {
  if (user.role === 'admin') return new Set((db.prepare('SELECT id FROM workspaces').all() as { id: number }[]).map(r => r.id));
  const s = new Set((db.prepare('SELECT DISTINCT workspace_id AS id FROM permissions WHERE user_id = ?').all(user.id) as { id: number }[]).map(r => r.id));
  const team = user.kind !== 'agent' && db.prepare("SELECT id FROM workspaces WHERE key = 'team'").get() as { id: number } | undefined;
  if (team) s.add(team.id);
  return s;
}

export function atLeast(l: Level, need: Level) {
  return rank[l] >= rank[need];
}
