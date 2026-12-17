import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomBytes } from 'crypto';
import { existsSync } from 'fs';
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'fs/promises';
import { join } from 'path';
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  BackupManifest,
  countDocumentFiles,
  createBackupArchive,
  dumpDatabaseToFile,
  extractBackupArchive,
  readManifestFromArchive,
} from './backup-archive';
import { decryptBackupFile, encryptBackupFile } from './backup-crypto';
import { BackupSettingsData, BackupSettingsService } from './backup-settings.service';
import { BACKUP_FOLDER_NAME, GoogleDriveBackupFile, GoogleDriveService } from './google-drive.service';

const DEFAULT_DAILY_TIME = '02:00';

export interface BackupStatus {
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

export interface UpdateBackupSettingsInput {
  googleClientId?: string;
  googleClientSecret?: string;
  password?: string;
  dailyTime?: string;
  enabled?: boolean;
}

export interface BackupResult {
  fileId: string;
  name: string;
  createdAt: string;
  sizeBytes: number;
  manifest: BackupManifest;
}

@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private runningPromise: Promise<unknown> | null = null;

  constructor(
    private readonly settings: BackupSettingsService,
    private readonly drive: GoogleDriveService,
  ) {}

  async getStatus(): Promise<BackupStatus> {
    const saved = await this.settings.read();
    const credentials = await this.drive.getCredentials();
    const googleConfigured = Boolean(credentials.clientId && credentials.clientSecret);
    return {
      googleConfigured,
      googleConnected: googleConfigured && Boolean(saved.refreshToken),
      googleEmail: saved.googleEmail || null,
      clientIdSet: Boolean(credentials.clientId),
      clientSecretSet: Boolean(credentials.clientSecret),
      redirectUri: this.drive.getRedirectUri(),
      appFolderName: BACKUP_FOLDER_NAME,
      passwordSet: Boolean(saved.password),
      dailyTime: saved.dailyTime || DEFAULT_DAILY_TIME,
      enabled: saved.enabled !== false,
      lastBackupAt: saved.lastBackupAt || null,
      lastBackupName: saved.lastBackupName || null,
      lastError: saved.lastError || null,
      running: Boolean(this.runningPromise),
      restorePending: existsSync(this.pendingManifestPath()),
    };
  }

  async updateSettings(input: UpdateBackupSettingsInput) {
    const current = await this.settings.read();
    const patch: Partial<BackupSettingsData> = {};
    let credentialsChanged = false;

    if (input.googleClientId !== undefined && input.googleClientId.trim() !== '') {
      const value = input.googleClientId.trim();
      if (value !== current.googleClientId) {
        patch.googleClientId = value;
        credentialsChanged = true;
      }
    }
    if (input.googleClientSecret !== undefined && input.googleClientSecret.trim() !== '') {
      const value = input.googleClientSecret.trim();
      if (value !== current.googleClientSecret) {
        patch.googleClientSecret = value;
        credentialsChanged = true;
      }
    }
    if (input.password !== undefined && input.password !== '') {
      if (input.password.length < 8) {
        throw new BadRequestException('Use at least 8 characters for the backup password.');
      }
      if (input.password !== current.password) patch.password = input.password;
    }
    if (input.dailyTime !== undefined) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.dailyTime)) {
        throw new BadRequestException('Choose a valid daily backup time.');
      }
      patch.dailyTime = input.dailyTime;
    }
    if (input.enabled !== undefined) patch.enabled = input.enabled;

    if (credentialsChanged) {
      patch.refreshToken = null;
      patch.googleEmail = null;
      patch.folderId = null;
      patch.lastError = null;
      this.drive.clearAccessToken();
    }

    await this.settings.update(patch);
    return this.getStatus();
  }

  async getConnectUrl(loginHint?: string) {
    return this.drive.createAuthUrl(loginHint);
  }

  async completeGoogleConnect(code: string, state: string) {
    return this.drive.completeAuth(code, state);
  }

  async disconnectGoogle() {
    await this.drive.disconnect();
    return this.getStatus();
  }

  async createBackup(): Promise<BackupResult> {
    if (this.runningPromise) {
      throw new ConflictException('A backup is already running. Wait for it to finish.');
    }
    const task = this.performBackup();
    this.runningPromise = task;
    try {
      return await task;
    } finally {
      this.runningPromise = null;
    }
  }

  async listBackups(): Promise<GoogleDriveBackupFile[]> {
    return this.drive.listBackups();
  }

  async previewBackup(fileId: string, password: string) {
    if (!password) throw new BadRequestException('Enter the backup password.');
    const { stageDir, archivePath } = await this.downloadAndDecrypt(fileId, password);
    try {
      let manifest: BackupManifest;
      try {
        manifest = await readManifestFromArchive(archivePath);
      } catch {
        throw new BadRequestException('This file is not a valid ComplyFood backup.');
      }
      return { fileId, manifest };
    } finally {
      await rm(stageDir, { recursive: true, force: true });
    }
  }

  async restoreBackup(fileId: string, password: string) {
    if (!password) throw new BadRequestException('Enter the backup password.');
    const { stageDir, archivePath } = await this.downloadAndDecrypt(fileId, password);
    let candidateDir: string | null = null;
    try {
      let manifest: BackupManifest;
      try {
        manifest = await readManifestFromArchive(archivePath);
      } catch {
        throw new BadRequestException('This file is not a valid ComplyFood backup.');
      }

      const restoreRoot = join(this.settings.getDataDir(), 'restore');
      await mkdir(restoreRoot, { recursive: true, mode: 0o700 });
      candidateDir = join(restoreRoot, `candidate-${randomBytes(6).toString('hex')}`);
      try {
        await extractBackupArchive(archivePath, candidateDir);
      } catch {
        throw new BadRequestException('This backup could not be unpacked. The file may be damaged.');
      }

      const pendingDir = join(restoreRoot, 'pending');
      await rm(pendingDir, { recursive: true, force: true });
      await rename(candidateDir, pendingDir);
      candidateDir = null;
      return {
        staged: true,
        manifest,
        message: 'Restore is ready. Stop ComplyFood, then start it again with ./start-complyfood.sh to finish the restore.',
      };
    } catch (error) {
      if (candidateDir) await rm(candidateDir, { recursive: true, force: true });
      throw error;
    } finally {
      await rm(stageDir, { recursive: true, force: true });
    }
  }

  async deleteBackup(fileId: string) {
    if (!fileId?.trim()) throw new BadRequestException('Choose a backup to delete.');
    await this.drive.deleteBackup(fileId);
    return { deleted: true };
  }

  /** Runs once a minute. The backup runs at most once per local day, when it is due. */
  @Cron('* * * * *')
  async scheduledBackupTick() {
    try {
      if (this.runningPromise) return;
      const saved = await this.settings.read();
      if (saved.enabled === false) return;
      if (!saved.password || !saved.refreshToken) return;
      if (!(await this.drive.isConfigured())) return;

      const now = new Date();
      const localDate = `${now.getFullYear()}-${this.pad(now.getMonth() + 1)}-${this.pad(now.getDate())}`;
      const localTime = `${this.pad(now.getHours())}:${this.pad(now.getMinutes())}`;
      if (localTime < (saved.dailyTime || DEFAULT_DAILY_TIME)) return;
      if (saved.lastAttemptDate === localDate) return;

      // Record the attempt first so a failure does not retry every minute.
      await this.settings.update({ lastAttemptDate: localDate });
      await this.createBackup();
    } catch (error) {
      this.logger.warn(`Scheduled backup did not complete: ${this.errorMessage(error)}`);
    }
  }

  private async performBackup(): Promise<BackupResult> {
    const saved = await this.settings.read();
    if (!saved.password) {
      throw new BadRequestException('Set a backup password in Settings > Backup first.');
    }
    if (!(await this.drive.isConnected())) {
      throw new BadRequestException('Connect Google Drive in Settings > Backup first.');
    }

    const workRoot = join(this.settings.getDataDir(), 'backup-tmp');
    await mkdir(workRoot, { recursive: true, mode: 0o700 });
    const stageDir = await mkdtemp(join(workRoot, 'run-'));

    try {
      const documentsDir = this.settings.getDocumentsDir();
      await mkdir(documentsDir, { recursive: true });
      const dumpPath = join(stageDir, 'database.sql');
      await dumpDatabaseToFile(dumpPath);

      const databaseInfo = await stat(dumpPath);
      const documentsInfo = await countDocumentFiles(documentsDir);
      const createdAt = new Date();
      const manifest: BackupManifest = {
        format: BACKUP_FORMAT,
        version: BACKUP_FORMAT_VERSION,
        createdAt: createdAt.toISOString(),
        appVersion: process.env.COMPLYFOOD_VERSION || '0.1.0',
        databaseBytes: databaseInfo.size,
        documentsCount: documentsInfo.count,
        documentsBytes: documentsInfo.bytes,
      };
      await writeFile(join(stageDir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });

      const archivePath = join(stageDir, 'archive.tgz');
      await createBackupArchive({ stageDir, documentsDir, archivePath });

      const encryptedPath = join(stageDir, 'backup.cfbackup');
      await encryptBackupFile(archivePath, encryptedPath, saved.password);
      const encryptedInfo = await stat(encryptedPath);
      const name = `complyfood-${this.fileStamp(createdAt)}.cfbackup`;

      const uploaded = await this.drive.uploadBackup(encryptedPath, name);
      await this.settings.update({
        lastBackupAt: createdAt.toISOString(),
        lastBackupName: name,
        lastError: null,
      });

      return {
        fileId: uploaded.id,
        name,
        createdAt: createdAt.toISOString(),
        sizeBytes: encryptedInfo.size,
        manifest,
      };
    } catch (error) {
      await this.settings.update({ lastError: this.errorMessage(error) }).catch(() => undefined);
      throw error;
    } finally {
      await rm(stageDir, { recursive: true, force: true });
    }
  }

  private async downloadAndDecrypt(fileId: string, password: string) {
    if (!fileId?.trim()) throw new BadRequestException('Choose a backup file.');
    const workRoot = join(this.settings.getDataDir(), 'backup-tmp');
    await mkdir(workRoot, { recursive: true, mode: 0o700 });
    const stageDir = await mkdtemp(join(workRoot, 'restore-'));
    try {
      const encryptedPath = join(stageDir, 'download.cfbackup');
      const archivePath = join(stageDir, 'archive.tgz');
      await this.drive.downloadBackup(fileId, encryptedPath);
      try {
        await decryptBackupFile(encryptedPath, archivePath, password);
      } catch (error) {
        throw new BadRequestException(this.errorMessage(error));
      }
      return { stageDir, archivePath };
    } catch (error) {
      await rm(stageDir, { recursive: true, force: true });
      throw error;
    }
  }

  private pendingManifestPath() {
    return join(this.settings.getDataDir(), 'restore', 'pending', 'manifest.json');
  }

  private pad(value: number) {
    return String(value).padStart(2, '0');
  }

  private fileStamp(date: Date) {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  }

  private errorMessage(error: unknown) {
    const message = error instanceof Error ? error.message : 'Backup request failed.';
    return message.slice(0, 500);
  }
}
