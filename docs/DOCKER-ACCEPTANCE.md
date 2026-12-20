# Docker: acceptance criteria

What has to be true before the Docker version is released. Each check has a number, so results can refer to it.

## Why

[Issue #1](https://github.com/InaGavazova/wednesday/issues/1): the app does not start on Windows 10 Pro. The issue has no error message, so the causes below come from reading the code.

| Where | What failed outside Linux when the issue was opened |
| --- | --- |
| `package.json`: `start`, `backup`, `reset-password` | `NODE_NO_WARNINGS=1 tsx ...` was Unix shell syntax. npm on Windows uses `cmd.exe`, which reads `NODE_NO_WARNINGS=1` as the name of a program and stops. **This is why `npm start` failed.** It works on a Mac. Since changed to commands without shell syntax; not yet run on Windows. |
| `playwright.config.ts` | `rm -rf` and `NAME=value command`: the tests do not start on Windows. |
| `README.md`, "Put it on a server" | `useradd`, `systemctl`, `journalctl`: Linux only, so not for Windows or Mac. |

Nothing Linux-only was found in the code of the app itself. That is from reading, not from a run on Windows.

## Must pass

### A. Start from a clean machine

"Clean" means: only Docker with Compose and a fresh copy of the project. No Node.js, no `node_modules`, no `.env`, no image or volume from before.

1. `docker compose up` builds and starts the app without any other step or file.
2. The log shows the setup link, and the link opens in a browser on the same computer exactly as printed.
3. `docker compose up -d` works too, and the README says how to find the link then.
4. Compose reports the container as `healthy`, and as unhealthy when the app does not answer.
5. Another port can be chosen with one documented setting. The printed link then has that port.
6. By default the app is reachable only from the same computer. Opening it to the network is a documented choice.

### B. First setup

1. The admin account is created through the link, once with examples and once with empty boards.
2. Logging in, adding an item, uploading a file and uploading a logo all work.
3. A second setup is refused, also after a restart.

### C. The data survives

Before each step there is an account, a changed item, an uploaded file, a logo and a chosen palette. After it, all of them are still there, the file opens, and the person is still logged in.

1. `docker compose restart`
2. `docker compose down`, then `docker compose up -d`
3. An update: a changed project, a new image, a new container. The README command for updating is the one used.
4. A forced stop (`docker kill`) right after a change, then a start. `PRAGMA integrity_check` says `ok`.
5. The database, its `-wal` and `-shm` files and the uploads are all in one named volume. Nothing that matters is written anywhere else in the container.
6. The README warns that `docker compose down -v` deletes everything.

### D. Both processor types

1. The image builds for `linux/amd64` and `linux/arm64` from the same Dockerfile.
2. On each of them the app starts and A2, B1, B2 and C2 pass.
3. `node_modules` from the host never gets into the image: esbuild has a different program for each system.

An emulated arm64 run counts for D2, but the result must say that it was emulated. One run on a real Apple Silicon Mac and one on Windows with Docker Desktop are needed before the README says they are tested.

### E. The README, followed word for word

1. Docker is the first way to install, and the manual way stays below it.
2. Someone who copies only the README commands, in order, gets to a working admin account. The commands work in PowerShell and in a Mac or Linux terminal.
3. It says what to install first (Docker Desktop, or Docker Engine with Compose) and how to get the project, with and without git.
4. Start, stop, update, back up, restore and reset a password each have a Docker command, and each was run. A backup ends up on the host, not only in the container, and restoring it into an empty volume brings everything back.
5. The manual steps say which systems they work on.

### F. Security

1. The app does not run as root in the container, and can write to its volume.
2. `.env`, `data/`, `backups/`, `.git` and `node_modules` are not in the image (`.dockerignore`). No code or password is written into the image or the compose file.
3. Behind an https proxy, the documented settings give a `Secure` login cookie, and the limit on wrong passwords counts each visitor separately. In a container the proxy is not on `loopback`, so the default `TRUST_PROXY` is not enough.
4. Without a proxy, a visitor cannot pretend to have another address with `X-Forwarded-For`.

### G. Nothing else breaks

1. `npm test` passes, and the manual installation on Linux still works.
2. `docker compose stop` ends the app by itself in under 5 seconds, without waiting to be killed.
3. The app starts again after the computer or Docker restarts, unless it was stopped on purpose.

## Easy to miss

- The app listens on `127.0.0.1` by default. In a container that cannot be reached from outside. A `.env` copied from `.env.example` also says `HOST=127.0.0.1` and must not break the container.
- The app has no handler for `SIGTERM`. As the first process in a container it ignores the signal (see G2).
- `npm start` writes `public/app.js` at every start. In the image it can be built once.
- Windows may check out files with CRLF line ends. A shell script with them does not start in the container.
- SQLite in WAL mode is not reliable on a folder shared from Windows or Mac. Use a named volume.
- Containers run in UTC. "Today", due dates and timed rules need a documented `TZ` setting.

## Not part of this

- Publishing the image to a registry. Until then, Compose builds it on the user's computer.
- Running without Docker on Windows. The npm scripts no longer need a Unix shell, but the README must not promise it before a run on a real Windows computer.

## Result

2026-12-20: **passes on Linux amd64. Not finished: arm64, Windows and Mac have not been run.**

Run in real containers with rootless Docker 29.10 and Compose 5.8 on Linux amd64, from a Docker without any image or volume. Port 4000 was taken on the test computer, so `PORT` was set from the start.

| Part | Result |
| --- | --- |
| A. Start | 1 to 5 pass. The link was in the log after 11 seconds, with the chosen port. An app that hangs is `unhealthy` after about 45 seconds. 6: only `127.0.0.1` is open by default; `BIND_ADDRESS=0.0.0.0` was checked only in the configuration |
| B. First setup | Passes, with examples and with empty boards |
| C. Data | Passes: restart, down and up, an update from a new folder, `docker kill` right after a change (`integrity_check`: ok). Outside the volume only a cache in `/tmp` is written |
| D. Processors | amd64 passes. **arm64 was not built or run**; its base image and esbuild exist. `node_modules` from the host stays out |
| E. README | The Docker commands for start, stop, log, update, backup, restore and password were run as written and work, also a restore into an empty volume. Not run: `git clone` and `git pull` of this version, because it is not published, PowerShell and a Mac terminal |
| F. Security | Passes. 3 was run behind Caddy with its own local certificate, not a public one |
| G. Nothing else breaks | Passes: `npm test` 121 of 121, the manual way on Linux (as `npm start`, not as a systemd service), stop in 0.3 seconds with exit code 0. After a restart of Docker the running app came back and the stopped one stayed stopped. The computer itself was not restarted |

Open, before the README drops its "not tested" notes:

1. One run on a real Apple Silicon Mac.
2. One run on Windows with Docker Desktop, with the commands in PowerShell.
3. On Docker Desktop with `BIND_ADDRESS=0.0.0.0`: whether all visitors seem to have one address and so share the limit on wrong passwords.

Fixed during the check: `TZ` now decides "today" everywhere on the server, with a test, and was confirmed in a container.
