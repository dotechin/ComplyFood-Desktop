import { Injectable } from '@nestjs/common';
import { homedir } from 'os';
import { chmod, mkdir, readFile, rename, writeFile } from 'fs/promises';
import { join } from 'path';

export interface BackupSettingsData {
  googleClientId?: string;
  googleClientSecret?: string;
  password?: string;
  dailyTime?: string;
  enabled?: boolean;
  refreshToken?: string | null;
  googleEmail?: string | null;
  folderId?: string | null;
  lastBackupAt?: string | null;
  lastBackupName?: string | null;
  lastError?: string | null;
  lastAttemptDate?: string | null;
}

/**
 * Local settings for the backup feature. Stored with owner-only permissions,
 * outside the backup itself so the password and Google token are never uploaded.
 */
@Injectable()
export class BackupSettingsService {
  readonly configDir: string;
  readonly filePath: string;
  private readonly dataDir: string;
  private readonly documentsDir: string;
  private cache: BackupSettingsData | null = null;

  constructor() {
    this.configDir = process.env.COMPLYFOOD_CONFIG_DIR?.trim() || join(homedir(), '.config', 'complyfood');
    this.filePath = join(this.configDir, 'backup.json');
    this.dataDir = process.env.COMPLYFOOD_DATA_DIR?.trim() || join(homedir(), '.local', 'share', 'complyfood');
    this.documentsDir = process.env.DOCUMENTS_DIR?.trim() || join(this.dataDir, 'documents');
  }

  getDataDir() {
    return this.dataDir;
  }

  getDocumentsDir() {
    return this.documentsDir;
  }

  async read(): Promise<BackupSettingsData> {
    if (this.cache) return { ...this.cache };
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as BackupSettingsData;
      this.cache = parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      if (this.isNotFound(error)) {
        this.cache = {};
      } else {
        throw new Error(`Cannot read backup settings. Check ${this.filePath}.`);
      }
    }
    return { ...this.cache };
  }

  async update(patch: Partial<BackupSettingsData>): Promise<BackupSettingsData> {
    const current = await this.read();
    const next: BackupSettingsData = { ...current, ...patch };
    await mkdir(this.configDir, { recursive: true, mode: 0o700 });
    await chmod(this.configDir, 0o700).catch(() => undefined);
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tempPath, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(tempPath, this.filePath);
    await chmod(this.filePath, 0o600).catch(() => undefined);
    this.cache = next;
    return { ...next };
  }

  private isNotFound(error: unknown) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
  }
}
