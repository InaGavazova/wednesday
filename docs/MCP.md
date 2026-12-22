# Wednesday for AI agents (MCP)

AI agents such as Claude Code and Claude Desktop can read and change Wednesday through MCP (the Model Context Protocol). They see the boards, find items, create tasks, change statuses and other columns, move items and write updates.

An agent works with **your personal API key**. It can see and change exactly what you can, and nothing else. A member's key never sees a board that the member cannot open.

## 1. Make a key

1. In Wednesday, click your name at the top right. That opens **Profile**.
2. Under **API keys**, give the key a name (for example `Claude Desktop`) and click **Create key**.
   For Claude Code, click **Create key and copy setup command** instead: it makes the key and copies the whole `claude mcp add …` command, with the key in it, so you can paste it in your terminal. Don't paste it into a chat with an AI: chats keep history.
3. Copy the key now: it starts with `wed_`, and it is shown only once. Wednesday keeps only a fingerprint (a SHA-256 hash), so nobody can show it again, not even an admin.

On the same page you can see when each key was last used, delete a key, and see what your keys did lately. A deleted key stops at once, even in the middle of a session. A key also stops when its person is deactivated.

A key cannot change your account: it cannot make or delete keys, change your password, name or email, or log out. For those, log in.

## 2. Connect the agent

### Claude Desktop: one button

1. In Wednesday, open **Profile > API keys** and click **Connect Claude Desktop**. Wednesday makes a key named `Claude Desktop`, copies it, and downloads `Wednesday.mcpb`.
2. Open `Wednesday.mcpb` (double-click it in your Downloads). Claude Desktop shows the extension: click **Install**.
3. When Claude Desktop asks for the **Wednesday API key**, paste it (Ctrl+V, or ⌘V on a Mac). It is already copied.
4. Then open Claude Desktop and say: *show my tasks in Wednesday*.

Nothing else to install: Claude Desktop runs the extension with its own built-in Node.js. The address of your Wednesday is built into the file. The key is **not** in the file: Claude Desktop asks for it once and keeps it in your computer's keychain, so a forgotten download, or a file someone forwards, gives nobody access.

Wednesday puts in its own address: `PUBLIC_URL` when it is set, otherwise the address you opened it with. A link from someone else cannot choose another server. The address must be `https://`, or `http://127.0.0.1` / `localhost` on the same computer (the desktop app). Behind a reverse proxy, set `PUBLIC_URL`. The browser preview has no button, because it has no server Claude Desktop could reach.

The ways below still work, for other agents or if you prefer to set things up by hand.

There are two ways. Both offer the same tools.

### Over HTTP (Claude Code and agents that speak MCP over HTTP)

Your Wednesday answers MCP at `/mcp`. For a Wednesday on your own computer that is `http://127.0.0.1:4000/mcp`.

The desktop app uses the same address while it is open. If port 4000 was taken when it first started, it uses another one and keeps it: the file `port.txt` in its data folder tells you which.

**Claude Code:**

```bash
claude mcp add --transport http wednesday http://127.0.0.1:4000/mcp \
  --header "Authorization: Bearer wed_YOUR_KEY"
```

Add `--scope user` to have it in every project. Check it with `claude mcp list`.

On a server, use its https address, for example `https://wednesday.example.com/mcp`. Send keys only over https, or only on your own computer.

### Over stdio (Claude Desktop and agents that start a program)

Wednesday serves a small program for this at `/wednesday-mcp.mjs`. It needs Node.js 18 or newer on the computer where the agent runs, and nothing else.

1. Download it: open `http://127.0.0.1:4000/wednesday-mcp.mjs` (or your server's address with `/wednesday-mcp.mjs`) and save the file somewhere it can stay, for example in your home folder.
2. Tell the agent to start it, with your Wednesday address and your key.

**Claude Desktop:** Settings, Developer, Edit Config. That opens `claude_desktop_config.json`. Add:

```json
{
  "mcpServers": {
    "wednesday": {
      "command": "node",
      "args": ["/Users/you/wednesday-mcp.mjs"],
      "env": {
        "WEDNESDAY_URL": "http://127.0.0.1:4000",
        "WEDNESDAY_API_KEY": "wed_YOUR_KEY"
      }
    }
  }
}
```

On Windows the path looks like `"C:\\Users\\you\\wednesday-mcp.mjs"`. Restart Claude Desktop after saving.

**Claude Code over stdio** (instead of HTTP):

```bash
claude mcp add wednesday --env WEDNESDAY_URL=http://127.0.0.1:4000 \
  --env WEDNESDAY_API_KEY=wed_YOUR_KEY -- node /path/to/wednesday-mcp.mjs
```

From a copy of the source code you can also run `npm run mcp` with the same two settings.

## 3. The tools

Columns, groups and statuses are named the way they are on the board: an agent writes `"Status": "Done"`, not an id. When a name does not exist, the answer lists the names that do, so the agent can correct itself.

| Tool | What it does |
| --- | --- |
| `list_boards` | The workspaces and boards you can see, with their ids |
| `get_board` | One board: its columns with their choices, its groups, and its items with readable values. `group` shows only one group, `limit` sets how many items (200 if left out) |
| `my_tasks` | Your tasks that are overdue, due today or due this week: the same list as **My work** |
| `search_items` | Items whose name, or the text in their text, long text, email, phone, link or tags cells, contains the words. On every board you can see; at most 50 |
| `get_item` | One item with all its values and its updates (comments) |
| `create_item` | A new item on a board. `group` is a group name (the first group if left out). `values` sets columns at once, for example `{"Status": "In progress", "Date": "2027-01-15", "Person": "Jamie Example"}` |
| `set_status` | The status of an item, by its label. With more than one status column, `column` says which |
| `set_value` | One cell, by column name. Status and dropdown take labels; people take full names or email addresses; a date is `YYYY-MM-DD`; a timeline is `YYYY-MM-DD to YYYY-MM-DD`; checkboxes take true or false; `null` clears the cell |
| `rename_item` | Another name for an item |
| `move_item` | To another group (`group`), or to another board (`board_id`). On another board, values move along by column name |
| `add_update` | An update (a comment) on an item. `@Name` notifies the person. `reply_to` answers an earlier update |

Board rules (automations) run after a change, the same as when a person makes it. A change that you could not make yourself fails with a short message, for example "Not found, or you have no access to it."

## 4. Limits and the log

- **Limit:** 300 requests a minute per key. One tool call can be a few requests (reading a board before changing it, for example). Over the limit, the answer is `429 Too Many Requests` with `Retry-After`. Change it with the setting `API_RATE_LIMIT`.
- **Log:** every request made with a key is written down: when, which key, what (method and path) and the result. You see your own last 50 under **What your keys did lately** on the Profile page. The log keeps 90 days.

## 5. Safety

- Keep a key like a password. Anybody who has it can act as you.
- Make one key per program, so you can delete one without stopping the others.
- `/mcp` refuses requests from a web page on another address, so a website open in your browser cannot use it.
- Keys work for the normal Wednesday API too (`Authorization: Bearer wed_…`), with the same rights, limit and log.
- Changing your password stops all your keys, and so does an admin resetting your password or deactivating your account. Make new keys after that.
- `wednesday-mcp.mjs` sends your key only over `https://`. It refuses a plain `http://` address, except `127.0.0.1` or `localhost` on this computer.
- A key cannot change your account, manage people or rights, or make or stop public client links, even when it belongs to an admin. Log in to do those. Deleting a key also stops any public client link it made in the last 90 days, before keys were barred from making them.

## For developers

- `src/server/apikeys.ts`: keys, the check on every request, the limit and the log
- `src/mcp/protocol.ts`: the MCP messages (`initialize`, `ping`, `tools/list`, `tools/call`). Protocol versions 2024-11-05 to 2025-11-25
- `src/mcp/tools.ts`: the tools. Each one only calls the normal API with the key, so every permission check stays in one place
- `src/mcp/stdio.ts`: the stdio program, bundled into `public/wednesday-mcp.mjs` by `npm run build`
- `src/server/mcp-route.ts`: `POST /mcp`. Answers are plain JSON (Streamable HTTP without streams); `GET` answers 405
- Tests: `tests/mcp.spec.ts`
