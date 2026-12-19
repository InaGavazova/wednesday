<div align="center">

# Wednesday

**An open-source, self-hosted alternative to the big project management platforms.**<br>
Boards, timelines, calendars and automations for small teams, on your own server and in your own colours.

[Features](#features) · [Install](#install) · [Put it on a server](#put-it-on-a-server) · [Translate](docs/TRANSLATING.md)

<img src="docs/screenshots/board.png" alt="A board with groups, people, statuses, timelines and budgets" width="100%">

</div>

## Why I built this

I run an animation studio, and for the past 10 years I've worked with pretty much every project management platform out there. We finally settled on one of the big ones and stayed for years.

But every year the price went up, the packages made less sense, and paid AI features kept showing up that we never asked for. When I got an extra $200 charge for AI agents I'd tried once, and spent a month emailing support about it, I decided to build my own.

Wednesday is the tool I wanted: simple, fast, on your own server, and free.

## See it work

Change a status, add an item, then look at the same work as a Kanban, a Gantt and a calendar.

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
- **Branding**: your own name, logo and colours
- **Languages**: English, plus one JSON file for each language you add
- **Private**: one SQLite file and one folder on your server, no tracking

The only request to another site is optional: typing an amount in USD on All Payments asks the European Central Bank for that day's exchange rate.

## Install

You need [Node.js](https://nodejs.org) 22.13 or newer. Open a terminal in the folder with this project and run:

```bash
npm install
npm start
```

The terminal prints a link like `http://127.0.0.1:4000/#setup=...`. Open it and create your admin account. You can start with a few examples or with empty boards.

If it says that the port is taken, write `PORT=4001` (or any free number) in a file called `.env` and start again.

Then, as the admin:

1. **Admin > Branding**: name, logo, colours, language.
2. **Admin > Users**: invite people. Each gets a temporary password that they change at the first login. No email is sent, so you pass it on yourself.
3. **Admin > Permissions**: who sees and edits which workspace. Edit on a workspace includes deleting the boards made there. Boards the app itself needs, such as the Project Register, can only be deleted by an admin.

## Put it on a server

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

Run it behind https whenever it can be reached from the internet. On plain http, passwords travel unprotected.

## Look after it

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

The tests use the ports 4710 to 4713. If one is taken: `TEST_PORT=5710 npm test`.

How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How to help: [CONTRIBUTING.md](CONTRIBUTING.md). Security problems: [SECURITY.md](SECURITY.md).

## License

Copyright (C) 2026 Wednesday contributors. [GNU AGPL 3.0](LICENSE), version 3 only, without any warranty.

You may use, change and share it for free, also at work. If you change it and let other people use your version, over a network too, you must offer them its source code under the same license.

The Montserrat font in `public/fonts` has its own [Open Font License](public/fonts/LICENSE.txt).
