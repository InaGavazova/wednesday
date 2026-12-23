<div align="center">

# Wednesday

**An open-source, self-hosted alternative to the big project management platforms.**<br>
Boards, timelines, calendars and automations for small teams, on your own server and in your own colours.

[Try it in your browser](https://inagavazova.github.io/wednesday/) · [Features](#features) · [Desktop app](#desktop-app-for-mac-and-windows) · [Install](#install) · [Put it on a server](#put-it-on-a-server) · [Translate](docs/TRANSLATING.md)

<img src="docs/screenshots/board.png" alt="A board with groups, people, statuses, timelines and budgets" width="100%">

</div>

## Why I built this

I run an animation studio, and for the past 10 years I've worked with pretty much every project management platform out there. We finally settled on one of the big ones and stayed for years.

But every year the price went up, the packages made less sense, and paid AI features kept showing up that we never asked for. When I got an extra $200 charge for AI agents I'd tried once, and spent a month emailing support about it, I decided to build my own.

Wednesday is the tool I wanted: simple, fast, on your own server, and free.

## See it work

Change a status, add an item, then look at the same work as a Kanban, a Gantt and a calendar.

Or [try it in your browser](https://inagavazova.github.io/wednesday/), with example content. It runs entirely in your browser and nothing is saved: a reload starts again.

<img src="docs/screenshots/demo.gif" alt="Changing a status, adding an item and switching between the views" width="100%">

## Gallery

| Kanban | Gantt |
| :---: | :---: |
| <img src="docs/screenshots/kanban.png" alt="Kanban: items in columns by status"> | <img src="docs/screenshots/gantt.png" alt="Gantt: every item on a time line"> |
| **My work** | **Branding** |
| <img src="docs/screenshots/my-work.png" alt="My work: what is overdue, for today and for this week"> | <img src="docs/screenshots/branding.png" alt="Branding: name, logo and colours"> |

### Six pastel palettes, or your own colours

| Butter | Sky | Sage |
| :---: | :---: | :---: |
| <img src="docs/screenshots/palette-butter.png" alt="The Butter palette, yellow"> | <img src="docs/screenshots/palette-sky.png" alt="The Sky palette, blue"> | <img src="docs/screenshots/palette-sage.png" alt="The Sage palette, green"> |
| **Lavender** | **Peach** | **Rose** |
| <img src="docs/screenshots/palette-lavender.png" alt="The Lavender palette, purple"> | <img src="docs/screenshots/palette-peach.png" alt="The Peach palette, orange"> | <img src="docs/screenshots/palette-rose.png" alt="The Rose palette, pink"> |

<sub>All people, companies and projects in the pictures are made up.</sub>

## Features

- **Boards**: statuses, people, dates, numbers, files, formulas, subitems, filters and saved views
- **Views**: table, Kanban, Gantt, calendar and cards
- **Projects**: boards from templates, and a register that creates the project board and its payment
- **Automations**: "when this, then that", with conditions, dates and monthly rules
- **Team**: updates with @mentions, notifications, My work, personal schedules, a knowledge hub
- **Client links**: a read-only Gantt for a client, without an account and without your internal rows
- **Bug button**: anyone can report a problem with a screenshot and follow it until it is fixed
- **AI agents**: Claude Code, Claude Desktop and other agents work in Wednesday over MCP, with a personal API key that has your rights. See [docs/MCP.md](docs/MCP.md)
- **Branding**: your own name, logo and colours
- **Languages**: English, plus one JSON file for each language you add
- **Private**: one SQLite file and one folder on your server, no tracking

The only request to another site is optional: typing an amount in USD on All Payments asks the European Central Bank for that day's exchange rate.

## Desktop app for Mac and Windows

For one person on one computer. Download, install and open it like any other app. No server, no Docker, no Node.js. Your data stays on this computer. The app window loads nothing from other sites: no fonts, scripts or files from Google or anyone else.

Download the file for your computer from [Releases](https://github.com/InaGavazova/wednesday/releases).

The app is not signed by Apple or Microsoft, so the first time, your computer asks if you trust it. These are the steps.

**Mac**

1. Download `Wednesday-…-mac-arm64.zip` for a Mac with an Apple chip (M1 or newer), or `Wednesday-…-mac-x64.zip` for an older Mac with an Intel chip. Not sure? Apple menu > **About This Mac**: "Chip: Apple" means arm64.
2. Open the `.zip` file (double-click it in Downloads). It unpacks into **Wednesday**. Drag **Wednesday** into **Applications**.
3. Open Wednesday from Applications. The Mac says that it cannot check the app: click **Done**, not Move to Trash.
4. Open **System Settings > Privacy & Security** and scroll down. Next to "Wednesday was blocked", click **Open Anyway**. Click **Open Anyway** again and enter your Mac password.

From then on, it opens normally.

**Windows**

1. Download `Wednesday-…-windows-setup.exe`.
2. Open it. If Windows says "Windows protected your PC", click **More info**, then **Run anyway**.
3. It installs itself in a few seconds, for your user only (no admin rights needed), and opens. Next time, open it from the Start menu.

**The first time it opens**, it asks for your name, email and a password. That makes your admin account. You can start with a few examples or with empty boards.

**Your data** is in this folder. To back it up, close Wednesday and copy the folder.

- Mac: `~/Library/Application Support/Wednesday`
- Windows: `%APPDATA%\Wednesday`

**A new version:** download it and install it the same way, over the old one. Your data stays.

Only this computer can open the app. For a team, where everybody opens Wednesday in their browser, use Docker below.

There is also a Linux version, `Wednesday-…-linux-x64.AppImage`: make it executable and open it. Its data is in `~/.config/Wednesday`.

Before every release, the Windows and Linux files are opened once automatically on their own system: first run, the admin account, close, open again. The Mac files are built and signed on Linux, so they are not opened automatically. Nobody has tried the app by hand on a Mac or Windows yet.

## Install

With Docker, Wednesday runs on a server or on your computer, for a whole team. The commands are the same on Windows, Mac and Linux, and you do not need Node.js. It has not been tested on Windows and Mac yet.

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. On a Linux server, install [Docker Engine](https://docs.docker.com/engine/install/) with the Compose plugin instead.

2. Get the project, with git:

   ```bash
   git clone https://github.com/InaGavazova/wednesday.git
   cd wednesday
   ```

   Without git: choose **Code > Download ZIP** on GitHub, unpack it and open a terminal in the unpacked folder, the one with `docker-compose.yml` in it.

3. Start it. The first time takes a few minutes:

   ```bash
   docker compose up -d
   ```

4. Show the log and open the link in it, which looks like `http://127.0.0.1:4000/#setup=...`. If there is more than one, use the last.

   ```bash
   docker compose logs
   ```

Create your admin account there. You can start with a few examples or with empty boards. After that, the app is at `http://127.0.0.1:4000`, and it starts again by itself together with Docker.

On Linux, put `sudo` before the `docker` commands if you are told that you have no permission.

Then, as the admin:

1. **Admin > Branding**: name, logo, colours, language.
2. **Admin > Users**: invite people. Each gets a temporary password that they change at the first login. No email is sent, so you pass it on yourself.
3. **Admin > Permissions**: who sees and edits which workspace. Edit on a workspace includes deleting the boards made there. Boards the app itself needs, such as the Project Register, can only be deleted by an admin.

### Settings

Settings are optional. Write them in a file called `.env` next to `docker-compose.yml`, then run `docker compose up -d` again. [.env.example](.env.example) explains them all.

| Setting | What it does |
| --- | --- |
| `PORT=4001` | Another port, for example when 4000 is taken |
| `TZ=Europe/London` | Your time zone, for "today" and due dates. Without it, Docker uses UTC |
| `BIND_ADDRESS=0.0.0.0` | Lets other computers on your network open the app, at `http://` + this computer's address + `:4000`. Without it, only this computer can |

## Look after it

Run these in the project folder.

| What | Command |
| --- | --- |
| Stop | `docker compose stop` |
| Start | `docker compose up -d` |
| See the log | `docker compose logs` |
| Forgotten password | An admin resets it in Admin > Users. If no admin can log in: `docker compose exec wednesday npm run reset-password you@example.com` |

Your data is in a Docker volume called `wednesday_data`, not in the project folder. It survives restarts and updates.

> [!WARNING]
> `docker compose down -v` deletes the volume with everything in it. Without `-v` your data stays.

### Back up

This works while the app runs. The copy lands in the folder `backups`, in a subfolder with the date and time (UTC). The last command only clears the copy inside the container.

```bash
docker compose exec wednesday npm run backup
docker compose cp wednesday:/app/backups .
docker compose exec wednesday sh -c "rm -rf backups/*"
```

Keep a copy on another machine.

### Update

Back up first. Then get the new version:

```bash
git pull
docker compose build --pull
docker compose up -d
```

Without git: download and unpack the new ZIP, copy your `.env` into it if you have one, and run the last two commands there. Your data is found again.

### Restore

This replaces the data you have now. Put the name of your backup in place of `2026-01-31T09-00-00`:

```bash
docker compose stop
docker compose up --no-start
docker compose cp backups/2026-01-31T09-00-00/. wednesday:/app/data
docker compose run --rm --user root wednesday sh -c "rm -f data/wednesday.db-wal data/wednesday.db-shm && chown -R node:node data"
docker compose up -d
```

It works the same on a new computer, after steps 1 and 2 of [Install](#install).

## Put it on a server

Run it behind https whenever it can be reached from the internet. On plain http, passwords travel unprotected.

1. Install it with Docker as above, with this `.env`. Use your own address:

   ```bash
   PUBLIC_URL=https://wednesday.example.com
   TRUST_PROXY=1
   ```

   `TRUST_PROXY=1` says that there is one reverse proxy in front. It makes the login cookie https-only and counts wrong passwords for each visitor separately. Keep `BIND_ADDRESS` out of this `.env`, so that nobody can go around the proxy.

2. Put a reverse proxy on the same server. With [Caddy](https://caddyserver.com), use [deploy/Caddyfile](deploy/Caddyfile) with your own address; it gets the certificate by itself. With nginx, pass `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`, and set `client_max_body_size 25m`.

3. Open the setup link from `docker compose logs` and create the admin account.

## Install without Docker

For Linux and Mac. On Windows, use Docker: this way has not been tested there yet.

You need [Node.js](https://nodejs.org) 22.13 or newer. Open a terminal in the folder with this project and run:

```bash
npm install
npm start
```

The terminal prints a link like `http://127.0.0.1:4000/#setup=...`. Open it and create your admin account.

If it says that the port is taken, write `PORT=4001` (or any free number) in a file called `.env` and start again.

### On a Linux server

These steps are for Linux with systemd. They use `/opt/wednesday` and a user called `wednesday`.

1. Put the project in `/opt/wednesday` and give it its own user:

   ```bash
   sudo useradd --system --create-home --shell /usr/sbin/nologin wednesday
   sudo chown -R wednesday: /opt/wednesday
   cd /opt/wednesday
   sudo -u wednesday npm install --omit=dev
   ```

2. Optional settings: `sudo -u wednesday cp .env.example .env`, then edit `.env`. Every setting is explained there.

3. Start it, now and after every restart of the server:

   ```bash
   sudo cp deploy/wednesday.service /etc/systemd/system/
   sudo systemctl enable --now wednesday
   ```

4. Put it behind https. With [Caddy](https://caddyserver.com), use [deploy/Caddyfile](deploy/Caddyfile) with your own address. With nginx, pass `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`, and set `client_max_body_size 25m`.

5. Read the setup code with `sudo journalctl -u wednesday`, open `https://your-address/#setup=THE-CODE` and create the admin account.

### Look after it without Docker

| What | How |
| --- | --- |
| Back up | `npm run backup` copies the database and the files to `backups/`, also while the app runs. Keep a copy on another machine. |
| Restore | Stop the app, put `wednesday.db` and `uploads` from the backup back into `data/`, remove any `wednesday.db-wal` and `wednesday.db-shm` next to it, start the app. |
| Update | Back up, replace the project files but keep `data/` and `.env`, run `npm install --omit=dev`, restart. |
| Forgotten password | An admin resets it in Admin > Users. If no admin can log in: `npm run reset-password -- you@example.com` on the server. |

On a server, run these as the app's user, for example `sudo -u wednesday npm run backup`.

## Develop

```bash
npm install
npx playwright install chromium   # once, for the tests
npm test
```

The desktop app: `npm run desktop` builds it for the computer it runs on, into `desktop/release`. On Linux, `node --import tsx desktop/smoke.ts desktop/release/linux-unpacked/wednesday` opens it once to check it. [.github/workflows/desktop.yml](.github/workflows/desktop.yml) builds and checks all three.

The browser preview: `npm run preview:build` makes `preview/dist`, static files for any web server. The real server code runs in the browser on an in-memory SQLite (sql.js); `preview/` has the small stand-ins for Node and Express. [.github/workflows/preview.yml](.github/workflows/preview.yml) puts it on GitHub Pages.

The tests use the ports 4710 to 4713. If one is taken: `TEST_PORT=5710 npm test`.

How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How to help: [CONTRIBUTING.md](CONTRIBUTING.md). Security problems: [SECURITY.md](SECURITY.md).

## License

Copyright (C) 2026 Wednesday contributors. [GNU AGPL 3.0](LICENSE), version 3 only, without any warranty.

You may use, change and share it for free, also at work. If you change it and let other people use your version, over a network too, you must offer them its source code under the same license.

The Montserrat font in `public/fonts` has its own [Open Font License](public/fonts/LICENSE.txt).
