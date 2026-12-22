# How it is built

One Node.js process: Express serves a JSON API and one page. The data is in SQLite through Node's own `node:sqlite`. The client is plain TypeScript without a framework, bundled by esbuild into `public/app.js` at every `npm start`, or once when the Docker image is built.

## Where things are

| Path | What |
| --- | --- |
| `src/server/index.ts` | Start: settings, database, starting boards, hourly rules |
| `src/server/app.ts` | Express app and the page shell |
| `src/server/db.ts` | Tables and migrations |
| `src/server/auth.ts`, `limiter.ts`, `setup.ts` | Sessions, limits on wrong passwords, the first admin |
| `src/server/perms.ts` | Who may see and edit what |
| `src/server/attached.ts` | Who may open an uploaded file |
| `src/server/values.ts` | The only place that stores cells |
| `src/server/apikeys.ts` | Personal API keys: the check, the limit and the log |
| `preview/` | The browser preview for GitHub Pages: `boot.ts` runs the real server in the page on sql.js, `sw.js` hands it the requests that are not fetch(), `shims/` stand in for Express, node:sqlite, fs, path, crypto and Buffer; `build.mjs` makes `preview/dist` |
| `desktop/` | The desktop app: `main.ts` runs the normal server inside Electron and opens a window; `smoke.ts` checks a built app; `electron-builder.yml` and `.github/workflows/desktop.yml` build it |
| `src/server/mcp-route.ts`, `src/mcp/` | MCP for AI agents, over HTTP (`/mcp`) and stdio. See [MCP.md](MCP.md) |
| `src/server/clean.ts` | Checks colours, links and settings before they are stored |
| `src/server/seed.ts`, `structure.ts` | Workspaces, boards and templates of a new installation |
| `src/server/demo.ts` | The optional examples |
| `src/server/projects.ts` | Project boards and the Project Register |
| `src/server/automations.ts` | "When this, then that" rules |
| `src/server/branding.ts` | Name, logo, colours, language |
| `src/server/routes/` | The API |
| `src/client/main.ts` | Pages, clicks, popups |
| `src/client/board-view.ts`, `pages.ts`, `brand.ts` | HTML of boards, My work, Branding |
| `src/client/bugs.ts` | The bug button and its panel |
| `src/client/i18n.ts` | `_()` and `_n()` |
| `src/shared/` | Used by both sides: palettes, links, Gantt |
| `Dockerfile`, `docker-compose.yml` | The container. |

## Data

A workspace has folders and boards. A board has groups, columns and items. A cell is a row in `item_values` with a JSON value. Views, automations and other board settings are JSON on the board.

To change a table, add a migration in `db.ts` with the next number. Never change an old one: other people's databases already have it.

## Client

Functions return HTML strings, and clicks are handled in one place by the `data-a` attribute. Anything that came from a person must go through `esc()` before it lands in HTML, colours and units included.

## Names the code relies on

Boards with built-in behaviour have a fixed `key`, so they can be renamed freely. Three workspaces have rules of their own:

- `projects`: project boards, schedules, "+ Create project"
- `team`: every member can edit it
- `archive`: shows the archived boards

Automations, views and the copying of values between boards find **columns by title**. If you rename a column in `structure.ts`, change it in the rules there too. The Project Register uses Client, Project name, Package, Returning client and Date; All Payments uses Gross Payment (USD), Net Payment (EUR), Status and Project.

## Starting boards and templates

Change `BOARDS` and `TEMPLATES` in `structure.ts`. They are created once, when the database is new.

## Palettes

Add one to `src/shared/palettes.ts` and it appears in Admin > Branding. A test checks that the text stays readable.

## Tests

`npm test` checks the types and the translations, then runs the browser tests on their own server, database and upload folder (`data/test.db`, `data/test-uploads`). One test looks for keys, real email addresses and data files in the project.
