# ComplyFood desktop app (Linux)

The desktop app starts ComplyFood like a normal program: double-click the
ComplyFood icon, a window opens. No terminal is needed.

The app runs fully on one PC and works offline. It starts its own local
database, API, and web app in the background, and stops them when you close
the window.

## What is inside the package

The `.deb` package contains:

- The ComplyFood API and web app (already built).
- PostgreSQL 16 (the local database), so you do not install it yourself.
- Electron (the window), which also runs the API and web app, so you do not
  install Node.js or pnpm to use the app.

The package needs the usual Linux Mint desktop libraries (GTK, NSS, and so
on). `apt` installs them for you if they are missing.

## Build the package

Do this on the Linux Mint 22.3 PC, in the repository folder. The build PC
needs Node.js 20 or newer, pnpm 9, and internet access (the build downloads
Electron and the PostgreSQL files).

```bash
./desktop/build-deb.sh
```

The result is `desktop/release/complyfood-desktop_<version>_amd64.deb`.
The first build takes some minutes.

## Install

```bash
sudo apt install ./desktop/release/complyfood-desktop_*_amd64.deb
```

Use `apt install`, not `dpkg -i`, so the needed system packages are installed
too. After the install, ComplyFood is in the application menu (Office
category). You can also start it from a terminal with `complyfood-desktop`.

On the first start, the window shows a short "Starting ComplyFood…" page.
The first start can take a little longer because the app prepares its
database. After that, the app opens at <http://localhost:3000> inside the
window.

## Where your data is kept

The desktop app uses the same folders as `./start-complyfood.sh`:

| What | Where |
| --- | --- |
| Settings (login secret, database address) | `~/.config/complyfood/complyfood.env` |
| Database files | `~/.local/share/complyfood/postgres` |
| Documents | `~/.local/share/complyfood/documents` |
| Logs | `~/.local/share/complyfood/logs` |
| Backup settings (Google Drive) | `~/.config/complyfood/backup.json` |

The database listens on `127.0.0.1:5432` only (this PC only). The API listens
on `127.0.0.1:4000` and the web app on `127.0.0.1:3000`. The window stops
all three when you close it.

### Coming from `./start-complyfood.sh` (Docker database)

If you used the terminal start before, your data is in the Docker database.
On the first desktop start, the app:

1. Copies your data from the Docker database into its own database folder.
2. Stops the Docker database container (so the port is free).

Your documents and settings stay where they are. You do not need Docker
after this.

Keep Docker running for the **first** desktop start, so the app can reach the
old database. If Docker is not running at that moment, the desktop app starts
with an empty database and the old data stays in Docker. In that case, either
restore your latest backup (Settings → Google Drive backup), or use this
order: close ComplyFood, start Docker, remove
`~/.local/share/complyfood/postgres`, then open ComplyFood again. The app
copies the Docker data and stops the container.

## Desktop icon, menu, and start on login

- The installer adds a menu entry (Office → ComplyFood) and the app icon.
- To start ComplyFood when you log in, open the menu **Options → Start
  automatically when I log in**. This adds a file in
  `~/.config/autostart/complyfood.desktop`. Select the item again to turn it
  off.

## Backup and restore

Use **Settings → Google Drive backup** in the app, the same as in the
terminal start. The backup and restore tools are inside the package, so you
do not need `psql` or `pg_dump` on the PC.

A restore that you confirm in the app is finished on the next start: close
the window, open ComplyFood again, and wait for "Finishing the data
restore…". See [`google-drive-backup.md`](google-drive-backup.md).

## Upgrade

Install the new `.deb` over the old one:

```bash
sudo apt install ./desktop/release/complyfood-desktop_<new-version>_amd64.deb
```

Your data stays in `~/.local/share/complyfood` and `~/.config/complyfood`.
The app updates the database tables on start when a new version needs it.
Close ComplyFood before you install the new version.

## Uninstall

```bash
sudo apt remove complyfood-desktop
```

This removes the program only. Your data stays in `~/.local/share/complyfood`
and `~/.config/complyfood`, so a later install finds it again.

To remove your data too (this cannot be undone; make a backup first):

```bash
rm -rf ~/.local/share/complyfood ~/.config/complyfood
```

## If the app does not start

The window shows the error message and the log folder path. The logs are in
`~/.local/share/complyfood/logs`:

- `postgres.log`: the local database.
- `api.log`: the API and database updates.
- `web.log`: the web app.

Common causes:

- **Port 3000, 4000, or 5432 is in use.** Another program (or a ComplyFood
  start script in a terminal) is running. Close it, then open ComplyFood
  again.
- **The earlier Docker database is still running.** Stop it with
  `docker stop complyfood-local-postgres-1`, then open ComplyFood again.
- **The window is empty or white.** Close ComplyFood and open it again. If it
  still fails, send the last lines of `api.log` and `web.log`.

## Check list for this step

1. Build the package with `./desktop/build-deb.sh`.
2. Install it with `sudo apt install ./desktop/release/complyfood-desktop_*_amd64.deb`.
3. Open ComplyFood from the application menu. The window opens and shows the
   login page.
4. Sign in with your existing account. Your data is there (if you came from
   the Docker database, the first start copied it).
5. Use the app offline: turn off the network, then open Simple HACCP, add a
   daily check, upload a document, and print a plan.
6. Close the window. Check that the app stops: `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/login` must fail (no reply).
7. Open ComplyFood again. Your new records are still there.
8. Make a backup with **Settings → Google Drive backup → Back up now**.
9. Upgrade test: build the package again (same version is fine), install it
   over the old one, open the app, and check that your data is still there.
10. Uninstall with `sudo apt remove complyfood-desktop`. Check that
    `~/.local/share/complyfood` still exists. Install again and check that
    your data is still there.
11. Optional: turn on **Options → Start automatically when I log in**, log
    out and in again, and check that ComplyFood opens.
