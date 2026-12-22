// The tools an AI agent gets. Each one only calls the normal Wednesday API with the person's key,
// so the agent can see and change exactly what that person can, and nothing else.
export type Call = (method: string, path: string, body?: unknown) => Promise<any>;
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

type Col = { id: number; title: string; type: string; is_subitem: number; settings: any };
type Tool = { name: string; title: string; description: string; inputSchema: any; annotations: Record<string, boolean | string>; run: (a: any, call: Call) => Promise<unknown> };

const READ = { readOnlyHint: true, openWorldHint: false }, WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const id = (description: string) => ({ type: 'integer', minimum: 1, description });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false });

async function people(call: Call): Promise<{ id: number; name: string; email?: string }[]> { return (await call('GET', '/api/users')).users; }

/** A cell as people read it: status and dropdown labels, names, dates, links. */
function readable(c: Col, v: any, users: { id: number; name: string }[], linked: Record<number, { name: string }>): unknown {
  if (v == null) return null;
  const s = c.settings ?? {};
  switch (c.type) {
    case 'status': return s.labels?.find((l: any) => l.id === v)?.label ?? null;
    case 'dropdown': return (v as number[]).map(i => s.options?.find((o: any) => o.id === i)?.label).filter(Boolean);
    case 'people': return (v as number[]).map(i => users.find(u => u.id === i)?.name ?? `#${i}`);
    case 'board_relation': case 'dependency': return (v as number[]).map(i => linked[i]?.name ?? `#${i}`);
    case 'timeline': return `${v.from} to ${v.to}`;
    case 'link': return v.text ? `${v.text} (${v.url})` : v.url;
    case 'file': return (v as any[]).map(f => f.name);
    case 'checkbox': return !!v;
    default: return v;
  }
}

/** What the agent wrote, as the value the API stores. */
function toValue(c: Col, v: any, users: { id: number; name: string; email?: string }[]): unknown {
  if (v === null || v === '' || (Array.isArray(v) && !v.length)) return null;
  const s = c.settings ?? {}, list = (x: any) => (Array.isArray(x) ? x : String(x).split(',')).map((y: any) => String(y).trim()).filter(Boolean);
  const label = (opts: any[] = [], t: string) => {
    const hit = opts.find(o => String(o.label).toLowerCase() === t.toLowerCase());
    if (!hit) throw new ApiError(400, `"${t}" is not a choice in ${c.title}. The choices are: ${opts.map(o => o.label).filter(Boolean).join(', ') || 'none'}.`);
    return hit.id;
  };
  switch (c.type) {
    case 'status': return label(s.labels, String(v));
    case 'dropdown': return list(v).map(t => label(s.options, t));
    case 'people': return list(v).map(t => {
      const u = users.find(x => x.name.toLowerCase() === t.toLowerCase() || x.email?.toLowerCase() === t.toLowerCase()) ?? users.filter(x => x.name.toLowerCase().startsWith(t.toLowerCase())).find((_x, _i, a) => a.length === 1);
      if (!u) throw new ApiError(400, `Nobody called "${t}". Use a full name or email address.`);
      return u.id;
    });
    case 'timeline': {
      if (typeof v === 'object') return v;
      const d = String(v).match(/\d{4}-\d{2}-\d{2}/g) ?? [];
      return d.length ? { from: d[0], to: d[1] ?? d[0] } : v;
    }
    case 'checkbox': return v === true || /^(true|yes|on|1|checked)$/i.test(String(v)) ? true : null;
    case 'numbers': case 'rating': return Number(v);
    case 'link': return typeof v === 'object' ? v : { url: String(v), text: '' };
    case 'file': return list(v).map(u => ({ name: u.split('/').filter(Boolean).pop() || 'file', url: u }));
    default: return typeof v === 'string' ? v : String(v);
  }
}

const findCol = (cols: Col[], c: string | number) => {
  const hit = cols.find(x => !x.is_subitem && (x.id === Number(c) || x.title.toLowerCase() === String(c).toLowerCase()));
  if (!hit) throw new ApiError(400, `This board has no column "${c}". Its columns are: ${cols.filter(x => !x.is_subitem).map(x => x.title).join(', ')}.`);
  return hit;
};
const findGroup = (groups: { id: number; name: string }[], g: string | number) => {
  const hit = groups.find(x => x.id === Number(g) || x.name.toLowerCase() === String(g).toLowerCase());
  if (!hit) throw new ApiError(400, `No group "${g}". The groups are: ${groups.map(x => x.name).join(', ')}.`);
  return hit;
};
const boardOf = async (call: Call, item: number) => (await call('GET', `/api/items/${item}`)).item as { id: number; name: string; board_id: number; group_id: number | null };

async function setValue(call: Call, item: number, column: string | number, value: unknown) {
  const it = await boardOf(call, item), F = await call('GET', `/api/boards/${it.board_id}/full`), col = findCol(F.columns, column);
  const out = await call('PUT', `/api/items/${item}/values/${col.id}`, { value: toValue(col, value, col.type === 'people' ? await people(call) : []) });
  return { item: it.id, column: col.title, value: readable(col, out.value, await people(call), {}), automations_run: out.automation?.done ?? [] };
}

export const TOOLS: Tool[] = [
  { name: 'list_boards', title: 'List boards', annotations: READ, inputSchema: obj({}),
    description: 'The workspaces and boards you can see, with their ids.',
    run: async (_a, call) => (await call('GET', '/api/workspaces')).workspaces.filter((w: any) => w.boards.length).map((w: any) => ({ workspace: w.name, boards: w.boards.map((b: any) => ({ id: b.id, name: b.name })) })) },
  { name: 'get_board', title: 'Read a board', annotations: READ,
    inputSchema: obj({ board_id: id('From list_boards'), group: { type: 'string', description: 'Only this group (name)' }, limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Most items to return, 200 if left out' } }, ['board_id']),
    description: 'A board: its columns with their choices, its groups, and its items with readable values.',
    run: async (a, call) => {
      const F = await call('GET', `/api/boards/${a.board_id}/full`), users = await people(call), cols = (F.columns as Col[]).filter(c => !c.is_subitem);
      const g = a.group ? findGroup(F.groups, a.group) : null;
      const items = (F.items as any[]).filter(i => !i.parent_id && (!g || i.group_id === g.id));
      return {
        board: { id: F.board.id, name: F.board.name, description: F.board.description, can_edit: F.board.level === 'edit' },
        columns: cols.map(c => ({ id: c.id, title: c.title, type: c.type, ...(c.settings?.labels ? { choices: c.settings.labels.map((l: any) => l.label).filter(Boolean) } : {}), ...(c.settings?.options ? { choices: c.settings.options.map((o: any) => o.label) } : {}) })),
        groups: F.groups.map((x: any) => ({ id: x.id, name: x.name })),
        items: items.slice(0, a.limit ?? 200).map(i => ({ id: i.id, name: i.name, group: F.groups.find((x: any) => x.id === i.group_id)?.name ?? null,
          values: Object.fromEntries(cols.map(c => [c.title, readable(c, i.values[c.id], users, F.linked)]).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length))) })),
        more: Math.max(0, items.length - (a.limit ?? 200)),
      };
    } },
  { name: 'my_tasks', title: 'My tasks', annotations: READ, inputSchema: obj({}),
    description: 'Your tasks that are overdue, due today or due this week (the items with your name and a date).',
    run: async (_a, call) => (await call('GET', '/api/mywork')).items.map((r: any) => ({ id: r.item_id, name: r.name, board: r.board, board_id: r.board_id, when: r.cat, from: r.from, to: r.to, status: r.status?.label || null })) },
  { name: 'search_items', title: 'Search items', annotations: READ, inputSchema: obj({ query: { type: 'string', minLength: 2 } }, ['query']),
    description: 'Find items by their name or the text in their cells, on every board you can see. At most 50.',
    run: async (a, call) => (await call('GET', `/api/search?q=${encodeURIComponent(a.query)}`)).items.map((i: any) => ({ id: i.id, name: i.name, board: i.board, board_id: i.board_id, group: i.group_name })) },
  { name: 'get_item', title: 'Read an item', annotations: READ, inputSchema: obj({ item_id: id('From get_board or search_items') }, ['item_id']),
    description: 'One item with all its values and its updates (comments).',
    run: async (a, call) => {
      const it = await boardOf(call, a.item_id), F = await call('GET', `/api/boards/${it.board_id}/full`), users = await people(call);
      const row = (F.items as any[]).find(i => i.id === it.id), cols = (F.columns as Col[]).filter(c => !c.is_subitem);
      const ups = (await call('GET', `/api/items/${it.id}/updates`)).updates;
      return { id: it.id, name: it.name, board: F.board.name, board_id: it.board_id, group: F.groups.find((g: any) => g.id === it.group_id)?.name ?? null,
        values: row ? Object.fromEntries(cols.map(c => [c.title, readable(c, row.values[c.id], users, F.linked)]).filter(([, v]) => v != null)) : {},
        updates: ups.map((u: any) => ({ id: u.id, by: u.user_name, at: u.created_at, text: u.body, reply_to: u.parent_id })) };
    } },
  { name: 'create_item', title: 'Create an item', annotations: WRITE,
    inputSchema: obj({ board_id: id('From list_boards'), name: { type: 'string', minLength: 1 }, group: { type: ['string', 'integer'], description: 'Group name or id; the first group if left out' },
      values: { type: 'object', description: 'Column title -> value, for example {"Status": "Working on it", "Date": "2027-01-15", "Owner": "Jamie Example"}' } }, ['board_id', 'name']),
    description: 'Add an item (a task) to a board, optionally with values.',
    run: async (a, call) => {
      const F = await call('GET', `/api/boards/${a.board_id}/full`), g = a.group != null ? findGroup(F.groups, a.group) : F.groups[0];
      if (!g) throw new ApiError(400, 'This board has no group to add to.');
      const users = await people(call), values: Record<number, unknown> = {};
      for (const [k, v] of Object.entries(a.values ?? {})) { const c = findCol(F.columns, k); values[c.id] = toValue(c, v, users); }
      const out = await call('POST', `/api/boards/${a.board_id}/items`, { name: a.name, group_id: g.id, values });
      return { id: out.id, board_id: a.board_id, group: g.name, name: a.name };
    } },
  { name: 'set_status', title: 'Change the status', annotations: WRITE,
    inputSchema: obj({ item_id: id('The item'), status: { type: 'string', description: 'The label, for example "Done"' }, column: { type: 'string', description: 'Which status column, when there is more than one' } }, ['item_id', 'status']),
    description: 'Set the status of an item by its label. Rules on the board may run after it.',
    run: async (a, call) => {
      const it = await boardOf(call, a.item_id), F = await call('GET', `/api/boards/${it.board_id}/full`);
      const sts = (F.columns as Col[]).filter(c => c.type === 'status' && !c.is_subitem);
      const col = a.column ? findCol(F.columns, a.column) : sts.find(c => c.title === 'Status') ?? sts[0];
      if (!col) throw new ApiError(400, 'This board has no status column.');
      return setValue(call, a.item_id, col.id, a.status);
    } },
  { name: 'set_value', title: 'Change a value', annotations: WRITE,
    inputSchema: obj({ item_id: id('The item'), column: { type: ['string', 'integer'], description: 'Column title or id' }, value: { description: 'Label, text, number, date (YYYY-MM-DD), "YYYY-MM-DD to YYYY-MM-DD", names, a link, true/false; null clears it' } }, ['item_id', 'column', 'value']),
    description: 'Change one cell of an item. Use get_board to see the columns and their choices.',
    run: async (a, call) => setValue(call, a.item_id, a.column, a.value) },
  { name: 'rename_item', title: 'Rename an item', annotations: WRITE, inputSchema: obj({ item_id: id('The item'), name: { type: 'string', minLength: 1 } }, ['item_id', 'name']),
    description: 'Give an item another name.',
    run: async (a, call) => { await call('PATCH', `/api/items/${a.item_id}`, { name: a.name }); return { id: a.item_id, name: a.name }; } },
  { name: 'move_item', title: 'Move an item', annotations: WRITE,
    inputSchema: obj({ item_id: id('The item'), group: { type: ['string', 'integer'], description: 'Group name or id, on the target board' }, board_id: id('Another board; values move along by column name') }, ['item_id']),
    description: 'Move an item to another group, or to another board.',
    run: async (a, call) => {
      if (a.group == null && a.board_id == null) throw new ApiError(400, 'Say where to: a group, a board_id or both.');
      const it = await boardOf(call, a.item_id), to = a.board_id ?? it.board_id, F = await call('GET', `/api/boards/${to}/full`);
      const g = a.group != null ? findGroup(F.groups, a.group) : undefined;
      await call('PATCH', `/api/items/${a.item_id}`, { ...(to !== it.board_id ? { board_id: to } : {}), ...(g ? { group_id: g.id } : {}) });
      return { id: a.item_id, board_id: to, group: g?.name ?? F.groups[0]?.name ?? null };
    } },
  { name: 'add_update', title: 'Write an update', annotations: WRITE,
    inputSchema: obj({ item_id: id('The item'), text: { type: 'string', minLength: 1 }, reply_to: id('An update id, to answer it') }, ['item_id', 'text']),
    description: 'Write an update (a comment) on an item. @Name mentions notify people.',
    run: async (a, call) => {
      const out = await call('POST', `/api/items/${a.item_id}/updates`, { body: a.text, ...(a.reply_to ? { parent_id: a.reply_to } : {}) });
      return { id: out.id, item_id: a.item_id, mentioned: out.mentioned?.length ?? 0 };
    } },
];

/** A tool call as MCP wants it back: the result as text and as data, or the problem as an error the agent can read. */
export async function runTool(tool: Tool, args: unknown, call: Call) {
  try {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new ApiError(400, 'The arguments must be an object.');
    for (const k of tool.inputSchema.required) if ((args as any)[k] === undefined) throw new ApiError(400, `${k} is missing.`);
    // ids go into addresses: only whole positive numbers ("../me" must not become another address)
    for (const [k, s] of Object.entries(tool.inputSchema.properties) as [string, any][]) {
      const v = (args as any)[k];
      if (s.type === 'integer' && v != null && !(Number.isSafeInteger(v) && v > 0)) throw new ApiError(400, `${k} must be a whole number above 0.`);
    }
    const out = await tool.run(args, call);
    const data = Array.isArray(out) ? { items: out } : out as object;
    return { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: data };
  } catch (e) {
    const msg = e instanceof ApiError ? (e.status === 404 ? 'Not found, or you have no access to it.' : e.status === 403 ? `Not allowed: ${e.message}` : e.message)
      : 'Something went wrong while talking to Wednesday.';
    if (!(e instanceof ApiError)) console.error(e);
    return { content: [{ type: 'text', text: msg }], isError: true };
  }
}

/** The normal API over HTTP, with the key. Shared by the stdio program and the HTTP route. */
export function httpCall(base: string, key: string, fetcher: typeof fetch = fetch): Call {
  return async (method, path, body) => {
    const r = await fetcher(base.replace(/\/+$/, '') + path, { method, headers: { authorization: `Bearer ${key}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 429) throw new ApiError(r.status, data.error ?? r.statusText);
    if (!r.ok) throw new ApiError(r.status, data.error ?? r.statusText);
    return data;
  };
}
