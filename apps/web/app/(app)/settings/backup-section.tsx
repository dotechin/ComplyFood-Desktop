'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPost } from '../../../lib/api';

interface BackupStatus {
  googleConfigured: boolean;
  googleConnected: boolean;
  googleEmail: string | null;
  clientIdSet: boolean;
  clientSecretSet: boolean;
  redirectUri: string;
  appFolderName: string;
  passwordSet: boolean;
  dailyTime: string;
  enabled: boolean;
  lastBackupAt: string | null;
  lastBackupName: string | null;
  lastError: string | null;
  running: boolean;
  restorePending: boolean;
}

interface BackupFile {
  id: string;
  name: string;
  sizeBytes: number;
  createdAt: string | null;
}

interface BackupManifest {
  format: string;
  version: number;
  createdAt: string;
  appVersion: string;
  databaseBytes: number;
  documentsCount: number;
  documentsBytes: number;
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatDate(value: string | null) {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function BackupSection() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [password, setPassword] = useState('');
  const [dailyTime, setDailyTime] = useState('02:00');
  const [enabled, setEnabled] = useState(true);

  const [selectedFile, setSelectedFile] = useState<BackupFile | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [preview, setPreview] = useState<BackupManifest | null>(null);
  const [restoreMessage, setRestoreMessage] = useState('');

  const loadFiles = useCallback(async (connected: boolean) => {
    if (!connected) {
      setFiles([]);
      return;
    }
    try {
      setFiles(await apiGet<BackupFile[]>('/backup/files'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load backups');
    }
  }, []);

  const loadStatus = useCallback(
    async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const next = await apiGet<BackupStatus>('/backup/status');
        setStatus(next);
        setDailyTime(next.dailyTime);
        setEnabled(next.enabled);
        await loadFiles(next.googleConnected);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load backup status');
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [loadFiles],
  );

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('backup');
    if (result === 'connected') setMessage('Google Drive is connected.');
    if (result === 'error') setError('Google Drive was not connected. Check the settings and try again.');
    if (result) window.history.replaceState({}, '', window.location.pathname);
    void loadStatus(true);
  }, [loadStatus]);

  const saveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy('settings');
    try {
      const payload: Record<string, unknown> = { dailyTime, enabled };
      if (googleClientId.trim()) payload.googleClientId = googleClientId.trim();
      if (googleClientSecret.trim()) payload.googleClientSecret = googleClientSecret.trim();
      if (password) payload.password = password;
      const updated = await apiPost<BackupStatus>('/backup/settings', payload);
      setStatus(updated);
      setGoogleClientSecret('');
      setPassword('');
      setMessage('Backup settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save backup settings');
    } finally {
      setBusy('');
    }
  };

  const connectGoogle = async () => {
    setError('');
    setMessage('');
    setBusy('connect');
    try {
      const { url } = await apiGet<{ url: string }>('/backup/google/connect');
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Google Drive');
      setBusy('');
    }
  };

  const disconnectGoogle = async () => {
    if (!window.confirm('Disconnect Google Drive? Existing backups stay in your Drive.')) return;
    setError('');
    setMessage('');
    setBusy('disconnect');
    try {
      setStatus(await apiPost<BackupStatus>('/backup/google/disconnect', {}));
      setFiles([]);
      setSelectedFile(null);
      setPreview(null);
      setMessage('Google Drive disconnected. Existing backups stay in your Drive.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect Google Drive');
    } finally {
      setBusy('');
    }
  };

  const runBackup = async () => {
    setError('');
    setMessage('');
    setBusy('backup');
    try {
      const result = await apiPost<{ name: string }>('/backup/run', {});
      setMessage(`Backup created: ${result.name}`);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup failed');
      await loadStatus();
    } finally {
      setBusy('');
    }
  };

  const refreshFiles = async () => {
    setError('');
    setBusy('files');
    try {
      await loadFiles(Boolean(status?.googleConnected));
    } finally {
      setBusy('');
    }
  };

  const selectFile = (file: BackupFile) => {
    setSelectedFile(file);
    setRestorePassword('');
    setPreview(null);
    setRestoreMessage('');
    setError('');
  };

  const checkBackup = async () => {
    if (!selectedFile) return;
    setError('');
    setRestoreMessage('');
    setBusy('preview');
    try {
      const result = await apiPost<{ manifest: BackupManifest }>('/backup/restore/preview', {
        fileId: selectedFile.id,
        password: restorePassword,
      });
      setPreview(result.manifest);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Unable to open the backup');
    } finally {
      setBusy('');
    }
  };

  const restoreBackup = async () => {
    if (!selectedFile || !preview) return;
    const confirmed = window.confirm(
      'Restore this backup? Current data and documents will be replaced after ComplyFood restarts.',
    );
    if (!confirmed) return;
    setError('');
    setMessage('');
    setBusy('restore');
    try {
      const result = await apiPost<{ message: string }>('/backup/restore', {
        fileId: selectedFile.id,
        password: restorePassword,
      });
      setRestoreMessage(result.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare the restore');
    } finally {
      setBusy('');
    }
  };

  const deleteFile = async (file: BackupFile) => {
    if (!window.confirm(`Delete "${file.name}" from Google Drive? This cannot be undone.`)) return;
    setError('');
    setMessage('');
    setBusy(`delete-${file.id}`);
    try {
      await apiDelete(`/backup/files/${encodeURIComponent(file.id)}`);
      if (selectedFile?.id === file.id) {
        setSelectedFile(null);
        setPreview(null);
        setRestorePassword('');
      }
      setMessage('Backup deleted.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete the backup');
    } finally {
      setBusy('');
    }
  };

  if (loading) {
    return (
      <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground shadow-card">
        Loading backup settings…
      </div>
    );
  }

  const connected = Boolean(status?.googleConnected);
  const canConnect = Boolean(status?.clientIdSet && status?.clientSecretSet);
  const canBackup = Boolean(status?.googleConnected && status?.passwordSet);

  return (
    <div className="rounded-lg border bg-card p-6 shadow-card">
      <h2 className="mb-1 text-lg font-semibold text-foreground">Google Drive backup</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Encrypted backups of the database and documents, stored in your Google Drive folder “{status?.appFolderName ?? 'ComplyFood Backups'}”.
        The backup password never leaves this PC. Keep a copy in a safe place: without it a backup cannot be restored.
      </p>

      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      {message && <p className="mb-3 text-sm text-success">{message}</p>}

      <div className="mb-5 grid gap-2 rounded-md bg-muted p-4 text-sm text-muted-foreground md:grid-cols-3">
        <p>
          <span className="font-medium text-foreground">Google Drive:</span>{' '}
          {connected ? `Connected${status?.googleEmail ? ` as ${status.googleEmail}` : ''}` : 'Not connected'}
        </p>
        <p>
          <span className="font-medium text-foreground">Last backup:</span> {formatDate(status?.lastBackupAt ?? null)}
        </p>
        <p>
          <span className="font-medium text-foreground">Automatic backup:</span>{' '}
          {status?.enabled === false ? 'Off' : `Daily at ${status?.dailyTime ?? '02:00'}`}
        </p>
        {status?.lastBackupName && (
          <p className="md:col-span-3">
            <span className="font-medium text-foreground">Last file:</span> {status.lastBackupName}
          </p>
        )}
        {status?.lastError && (
          <p className="text-danger md:col-span-3">Last backup problem: {status.lastError}</p>
        )}
        {status?.restorePending && (
          <p className="text-danger md:col-span-3">
            A restore is ready. Stop ComplyFood, then start it again with <code>./start-complyfood.sh</code> to finish the restore.
          </p>
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runBackup()}
          disabled={!canBackup || busy !== '' || status?.running}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'backup' || status?.running ? 'Backing up…' : 'Back up now'}
        </button>
        {connected ? (
          <button
            type="button"
            onClick={() => void disconnectGoogle()}
            disabled={busy !== ''}
            className="rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect Google Drive'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void connectGoogle()}
            disabled={!canConnect || busy !== ''}
            className="rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'connect' ? 'Opening Google…' : 'Connect Google Drive'}
          </button>
        )}
        {connected && (
          <button
            type="button"
            onClick={() => void refreshFiles()}
            disabled={busy !== ''}
            className="rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'files' ? 'Refreshing…' : 'Refresh backup list'}
          </button>
        )}
      </div>

      {!status?.googleConfigured && (
        <p className="mb-5 text-sm text-muted-foreground">
          To start, follow the one-time Google setup in <code>docs/operations/google-drive-backup.md</code>, then paste the Client ID and Client secret below.
        </p>
      )}

      <form onSubmit={saveSettings} className="mb-6 space-y-4 rounded-md border border-input p-4">
        <h3 className="text-sm font-semibold text-foreground">Backup settings</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="backup-google-client-id" className="block text-sm font-medium text-foreground">
              Google Client ID
            </label>
            <input
              id="backup-google-client-id"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
              placeholder={status?.clientIdSet ? 'Saved — leave empty to keep' : 'Paste Client ID'}
              autoComplete="off"
              className="w-full rounded-md border border-input px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="backup-google-client-secret" className="block text-sm font-medium text-foreground">
              Google Client secret
            </label>
            <input
              id="backup-google-client-secret"
              type="password"
              value={googleClientSecret}
              onChange={(e) => setGoogleClientSecret(e.target.value)}
              placeholder={status?.clientSecretSet ? 'Saved — leave empty to keep' : 'Paste Client secret'}
              autoComplete="new-password"
              className="w-full rounded-md border border-input px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="backup-password" className="block text-sm font-medium text-foreground">
              Backup password
            </label>
            <input
              id="backup-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              placeholder={status?.passwordSet ? 'Saved — leave empty to keep' : 'At least 8 characters'}
              autoComplete="new-password"
              className="w-full rounded-md border border-input px-3 py-2 text-sm"
            />
            <p className="text-xs text-muted-foreground">
              Changing the password only affects new backups. Keep old passwords for old backups.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="backup-daily-time" className="block text-sm font-medium text-foreground">
                Daily backup time
              </label>
              <input
                id="backup-daily-time"
                type="time"
                value={dailyTime}
                onChange={(e) => setDailyTime(e.target.value)}
                required
                className="w-full rounded-md border border-input px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-end gap-2 pb-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Automatic backup
            </label>
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            Authorized redirect URI for Google Cloud: <code className="break-all">{status?.redirectUri}</code>
          </p>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy !== ''}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'settings' ? 'Saving…' : 'Save backup settings'}
          </button>
        </div>
      </form>

      {connected && (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-foreground">Backups in Google Drive</h3>
          {files.length === 0 ? (
            <p className="text-sm text-muted-foreground">No backups yet. Use “Back up now” to make the first one.</p>
          ) : (
            <div className="space-y-2">
              {files.map((file) => (
                <div key={file.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted p-3">
                  <div>
                    <p className="font-medium text-foreground">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(file.createdAt)} · {formatBytes(file.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => selectFile(file)}
                      className="rounded-md border border-input bg-card px-3 py-1.5 text-sm text-foreground transition hover:bg-muted"
                    >
                      {selectedFile?.id === file.id ? 'Selected' : 'Restore…'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteFile(file)}
                      disabled={busy !== ''}
                      className="rounded-md border border-input bg-card px-3 py-1.5 text-sm text-danger transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy === `delete-${file.id}` ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedFile && (
            <div className="mt-4 space-y-3 rounded-md border border-input p-4">
              <h3 className="text-sm font-semibold text-foreground">Restore from {selectedFile.name}</h3>
              <p className="text-xs text-muted-foreground">
                Enter the password used for this backup. The app checks the file first and shows what it contains.
                Nothing changes until you confirm the restore and restart ComplyFood.
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <label htmlFor="restore-password" className="block text-sm font-medium text-foreground">
                    Backup password
                  </label>
                  <input
                    id="restore-password"
                    type="password"
                    value={restorePassword}
                    onChange={(e) => {
                      setRestorePassword(e.target.value);
                      setPreview(null);
                    }}
                    autoComplete="off"
                    className="rounded-md border border-input px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void checkBackup()}
                  disabled={!restorePassword || busy !== ''}
                  className="rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy === 'preview' ? 'Checking…' : 'Check backup'}
                </button>
                <button
                  type="button"
                  onClick={() => void restoreBackup()}
                  disabled={!preview || busy !== ''}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy === 'restore' ? 'Preparing restore…' : 'Restore this backup'}
                </button>
              </div>
              {preview && (
                <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">Backup contents</p>
                  <p>Made: {formatDate(preview.createdAt)}</p>
                  <p>Database size: {formatBytes(preview.databaseBytes)}</p>
                  <p>
                    Documents: {preview.documentsCount} file{preview.documentsCount === 1 ? '' : 's'} ({formatBytes(preview.documentsBytes)})
                  </p>
                  <p>App version: {preview.appVersion}</p>
                </div>
              )}
              {restoreMessage && <p className="text-sm text-success">{restoreMessage}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
