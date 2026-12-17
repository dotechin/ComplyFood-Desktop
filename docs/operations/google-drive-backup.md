# Google Drive backup and restore

This page explains the one-time Google setup and how to use encrypted backups in ComplyFood. You need internet for backup and restore. The app and your normal work stay offline.

## What a backup contains

One backup is one encrypted file named like `complyfood-20261217T021500Z.cfbackup`. It contains:

- a full dump of the ComplyFood PostgreSQL database;
- the whole local documents folder (`~/.local/share/complyfood/documents`);
- a small `manifest.json` with the date, app version, and sizes.

The backup does **not** contain the backup password, the Google sign-in token, logs, or the app code. Those are in `~/.config/complyfood` on the PC.

The archive is encrypted on the PC with AES-256-GCM before upload. The key comes from your backup password. Google only sees an encrypted `.cfbackup` file and cannot read the records or documents.

## Before you start

Check these three things:

1. You can sign in to the Google account that owns the Drive you want to use.
2. The account has enough free space. Free Google accounts have 15 GB shared by Gmail, Drive, and Photos. Keep room for several backups: old backups are not deleted automatically.
3. You can keep two safe copies of four things needed on a new PC:
   - the Google account email and password;
   - the **Google Client ID** and **Client secret** (below);
   - the **backup password** (below).

Without the backup password, a backup cannot be restored. ComplyFood cannot recover it.

## One-time Google setup (about 10 minutes)

ComplyFood uses Google OAuth **Personal mode**. Google designed this mode for an app used only by the account that created it. It needs no Google review, shows no "unverified app" warning, and the sign-in does not expire after seven days. Only the Google account that creates the app can sign in.

1. Open the Google Cloud Console Personal mode page:
   <https://console.cloud.google.com/auth/overview/personal>
   Sign in with your Google account. If asked, create a new project in Personal mode (the default name is fine).
2. Choose application type **Web application**.
3. Add this exact Authorized redirect URI:

   ```text
   http://127.0.0.1:4000/api/v1/backup/google/callback
   ```

4. Accept the Terms of Service and click **Continue**.
5. Copy the **Client ID** and **Client secret** from the dialog. Keep the secret private. If you close the dialog, rotate or create a new client secret if you did not save it.
6. Enable the Google Drive API for this project if it is not enabled yet:
   <https://console.cloud.google.com/apis/library/drive.googleapis.com>
   Select the same Personal mode project, then click **Enable**.

Google changes console labels from time to time. If a label is different, look for the same item.

## Connect ComplyFood

1. Start ComplyFood on the PC with `./start-complyfood.sh` and sign in as an organization admin.
2. Open **Settings**, then the **Google Drive backup** card.
3. Paste the **Client ID** and **Client secret**.
4. Choose a **backup password** of at least 8 characters. Longer is better. Write it down in two safe places away from the PC.
5. Choose the daily backup time. Automatic backup is on by default. Save.
6. Click **Connect Google Drive**. Sign in with the same Google account and approve the request. Google returns you to **Settings** and the card shows "Connected as …".
7. Click **Back up now**. The first backup runs and the list below shows the new file. It also appears in your Google Drive inside the folder **ComplyFood Backups**.

### What Google permission does the app ask for?

The app asks for `drive.file`, plus `openid` and `email` to show which account is connected. `drive.file` lets ComplyFood create and manage files it created itself. It cannot see or change your other Drive files. You can remove the permission at any time at <https://myaccount.google.com/permissions>, and you can disconnect Google Drive in ComplyFood Settings.

## Automatic backup

- The app checks once a minute. A backup starts at the chosen daily time, at most once per local day.
- If the PC was off at that time, the backup starts when ComplyFood starts later that day, as long as it is still allowed to run.
- ComplyFood must be running for automatic backup. The desktop app (Step 4) will start it on login.
- A failed automatic backup is shown in the card. Manual **Back up now** still works.
- Old backups are never deleted automatically. Delete old ones from the card or from the Google Drive folder. Deleting a backup cannot be undone.
- The app and Google Drive must be reachable by internet for the upload. Normal local use does not need internet.

The password, Google Client secret, refresh token, and last backup status are stored in `~/.config/complyfood/backup.json` with owner-only permissions (600). They are outside the backup so they are never uploaded.

## Restore a backup

### On the same PC

1. Open **Settings → Google Drive backup** and click **Restore…** next to a backup.
2. Enter the backup password and click **Check backup**. The app downloads the backup, decrypts it, and shows the date, database size, and document count. Nothing has changed yet.
3. Click **Restore this backup** and confirm.
4. Stop ComplyFood with Ctrl+C, then start it again with `./start-complyfood.sh`. The start script finishes the restore before the API opens the database.
5. Sign in and check the logs, documents, and reports.

What the restart does:

- restores the database inside one transaction; if the import fails, the database rolls back and the old database stays;
- moves the old documents folder to `~/.local/share/complyfood/restore/previous-documents-<time>`;
- moves the restored documents into `~/.local/share/complyfood/documents`;
- removes the temporary restore files.

If the restore does not finish, the message is printed in the terminal. The previous documents copy is kept under `~/.local/share/complyfood/restore/`.

### On a clean PC

1. Install ComplyFood and start it once. Register a temporary admin account and sign in.
2. In **Settings → Google Drive backup**, enter the **same Client ID and Client secret** you used on the old PC. This lets Google show the old ComplyFood backups to the app. Choose a backup password and connect the same Google account.
3. Open the backup list, choose the backup, enter the backup password, click **Check backup**, then **Restore this backup**.
4. Stop and start ComplyFood again with `./start-complyfood.sh`.
5. The database is now the old one. Sign in with the old account. If the temporary account disappears, that is expected: the old database replaced the new one.
6. Check all records and documents against the old PC.

## Test checklist for Step 3

A backup is not proven until a restore works on a clean PC:

1. Make a backup with **Back up now** on PC A. Confirm the file is in Google Drive and the app shows the last backup time.
2. Download and restore it on clean PC B using the same Google client and backup password. Confirm login, records, and documents match.
3. Make a small change on a test copy, restore again, and confirm the data returns to the backup point.
4. Try a wrong password. The preview must fail and show an error, with no data changed.
5. Turn off Wi-Fi. Normal local use must still work; backup shows an error and leaves local data unchanged.

## Troubleshooting

- **`redirect_uri_mismatch` at Google sign-in:** the Authorized redirect URI in Google Cloud must be exactly `http://127.0.0.1:4000/api/v1/backup/google/callback`. Check for spaces, `localhost` instead of `127.0.0.1`, or a missing `/` segment.
- **"Google did not return a long-lived sign-in":** remove ComplyFood access at <https://myaccount.google.com/permissions>, then click **Connect Google Drive** again and approve.
- **"Google Drive sign-in has expired or was revoked":** click **Connect Google Drive** again.
- **"Cannot open the backup. The password is wrong, or the file is damaged.":** check the password. Each backup keeps the password that was set when it was made. Changing the backup password later does not change old files.
- **Backup fails during database dump:** make sure ComplyFood is running and the local database is reachable. The message is also shown in the Settings card and in `~/.local/share/complyfood/logs/api.log`.
- **Google Drive full:** delete old backups in the Settings card, or move to a paid storage plan. The backup does not delete old files for you.
