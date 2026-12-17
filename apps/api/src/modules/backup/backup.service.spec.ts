import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { BackupService } from './backup.service';
import { BackupSettingsService } from './backup-settings.service';
import { GoogleDriveService } from './google-drive.service';

describe('BackupService settings', () => {
  let dir: string;
  let service: BackupService;
  let drive: GoogleDriveService;
  let settings: BackupSettingsService;
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cfbackup-service-'));
    process.env.COMPLYFOOD_CONFIG_DIR = join(dir, 'config');
    process.env.COMPLYFOOD_DATA_DIR = join(dir, 'data');
    process.env.DOCUMENTS_DIR = join(dir, 'data', 'documents');
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;
    settings = new BackupSettingsService();
    drive = new GoogleDriveService(settings);
    service = new BackupService(settings, drive);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    for (const key of ['COMPLYFOOD_CONFIG_DIR', 'COMPLYFOOD_DATA_DIR', 'DOCUMENTS_DIR', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI']) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  it('saves backup settings without exposing secrets in status', async () => {
    const status = await service.updateSettings({
      googleClientId: 'client-id',
      googleClientSecret: 'client-secret',
      password: 'backup-password',
      dailyTime: '03:15',
      enabled: true,
    });
    expect(status.googleConfigured).toBe(true);
    expect(status.clientSecretSet).toBe(true);
    expect(status.passwordSet).toBe(true);
    expect(status.dailyTime).toBe('03:15');
    expect(JSON.stringify(status)).not.toContain('client-secret');
    expect(JSON.stringify(status)).not.toContain('backup-password');
  });

  it('disconnects Google Drive when the client credentials change', async () => {
    await service.updateSettings({
      googleClientId: 'client-id',
      googleClientSecret: 'client-secret',
      password: 'backup-password',
    });
    await settings.update({ refreshToken: 'refresh-token', googleEmail: 'owner@example.com', folderId: 'folder-1' });
    expect((await service.getStatus()).googleConnected).toBe(true);

    const status = await service.updateSettings({ googleClientId: 'new-client-id' });
    expect(status.googleConnected).toBe(false);
    expect(status.googleEmail).toBeNull();
    expect((await settings.read()).refreshToken).toBeNull();
    expect((await settings.read()).folderId).toBeNull();
  });

  it('rejects a short backup password', async () => {
    await expect(service.updateSettings({ password: 'short' })).rejects.toThrow('at least 8 characters');
  });

  it('prepares the Google sign-in URL only after client credentials are saved', async () => {
    await expect(service.getConnectUrl()).rejects.toThrow('Google Client ID');
    await service.updateSettings({ googleClientId: 'client-id', googleClientSecret: 'client-secret' });
    const url = await service.getConnectUrl('owner@example.com');
    expect(url).toContain('accounts.google.com/o/oauth2/v2/auth');
    expect(url).toContain('client_id=client-id');
    expect(url).toContain('drive.file');
    expect(url).toContain('access_type=offline');
  });
});
