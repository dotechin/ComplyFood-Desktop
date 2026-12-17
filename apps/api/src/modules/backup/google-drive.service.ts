import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { stat } from 'fs/promises';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { BackupSettingsService } from './backup-settings.service';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'];
export const BACKUP_FOLDER_NAME = 'ComplyFood Backups';

export interface GoogleDriveBackupFile {
  id: string;
  name: string;
  sizeBytes: number;
  createdAt: string | null;
}

@Injectable()
export class GoogleDriveService {
  private readonly oauthStates = new Map<string, { expiresAt: number }>();
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly settings: BackupSettingsService) {}

  getRedirectUri() {
    return process.env.GOOGLE_REDIRECT_URI?.trim() || 'http://127.0.0.1:4000/api/v1/backup/google/callback';
  }

  async getCredentials() {
    const saved = await this.settings.read();
    return {
      clientId: process.env.GOOGLE_CLIENT_ID?.trim() || saved.googleClientId?.trim() || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || saved.googleClientSecret?.trim() || '',
    };
  }

  async isConfigured() {
    const { clientId, clientSecret } = await this.getCredentials();
    return Boolean(clientId && clientSecret);
  }

  async isConnected() {
    const saved = await this.settings.read();
    return Boolean(saved.refreshToken) && (await this.isConfigured());
  }

  clearAccessToken() {
    this.accessToken = null;
  }

  async createAuthUrl(loginHint?: string) {
    const { clientId } = await this.getCredentials();
    if (!clientId) {
      throw new BadRequestException('Add your Google Client ID and Client secret in Settings > Backup first.');
    }
    this.pruneStates();
    const state = randomBytes(24).toString('hex');
    this.oauthStates.set(state, { expiresAt: Date.now() + 10 * 60_000 });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: this.getRedirectUri(),
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    if (loginHint) params.set('login_hint', loginHint);
    return `${OAUTH_AUTH_URL}?${params.toString()}`;
  }

  async completeAuth(code: string, state: string) {
    this.pruneStates();
    const entry = this.oauthStates.get(state);
    this.oauthStates.delete(state);
    if (!entry || entry.expiresAt <= Date.now()) {
      throw new BadRequestException('Google sign-in expired or is not valid. Start again from Settings > Backup.');
    }

    const { clientId, clientSecret } = await this.credentialsOrThrow();
    const tokenResponse = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: this.getRedirectUri(),
        grant_type: 'authorization_code',
      }).toString(),
    });
    const tokenData: any = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenData.refresh_token) {
      throw new BadRequestException(
        tokenData.error_description || tokenData.error || 'Google did not return a long-lived sign-in. Try connecting again.',
      );
    }
    this.accessToken = {
      value: tokenData.access_token,
      expiresAt: Date.now() + Math.max(60, tokenData.expires_in || 3600) * 1000 - 60_000,
    };

    let email: string | null = null;
    try {
      const userResponse = await fetch(USERINFO_URL, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (userResponse.ok) {
        const user: any = await userResponse.json();
        email = user.email || null;
      }
    } catch {
      // The connection still works without the email label.
    }

    await this.settings.update({ refreshToken: tokenData.refresh_token, googleEmail: email, folderId: null });
    return email;
  }

  async disconnect() {
    this.accessToken = null;
    await this.settings.update({ refreshToken: null, googleEmail: null, folderId: null });
  }

  async uploadBackup(filePath: string, name: string): Promise<GoogleDriveBackupFile> {
    const folderId = await this.ensureFolder();
    const fileInfo = await stat(filePath);
    const initResponse = await this.request(
      `${UPLOAD_API}/files?${new URLSearchParams({ uploadType: 'resumable', fields: 'id,name,size,createdTime' })}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': 'application/octet-stream',
          'X-Upload-Content-Length': String(fileInfo.size),
        },
        body: JSON.stringify({
          name,
          parents: [folderId],
          appProperties: { complyfoodBackup: '1' },
        }),
      },
    );
    const location = initResponse.headers.get('location');
    if (!location) throw new ServiceUnavailableException('Google Drive did not start the upload. Try again.');

    const token = await this.getAccessToken();
    const uploadResponse = await fetch(location, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(fileInfo.size),
        Authorization: `Bearer ${token}`,
      },
      body: createReadStream(filePath) as any,
      duplex: 'half',
    } as any);
    if (!uploadResponse.ok) {
      throw await this.driveError(uploadResponse, 'upload the backup');
    }
    const uploaded: any = await uploadResponse.json().catch(() => ({}));
    return {
      id: uploaded.id,
      name: uploaded.name || name,
      sizeBytes: Number(uploaded.size || fileInfo.size),
      createdAt: uploaded.createdTime || null,
    };
  }

  async listBackups(): Promise<GoogleDriveBackupFile[]> {
    const folderId = await this.ensureFolder();
    const files: GoogleDriveBackupFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: `'${folderId}' in parents and trashed = false and name contains '.cfbackup'`,
        spaces: 'drive',
        fields: 'nextPageToken,files(id,name,size,createdTime)',
        pageSize: '100',
        orderBy: 'createdTime desc',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await this.request(`${DRIVE_API}/files?${params.toString()}`);
      const data: any = await response.json();
      for (const file of data.files || []) {
        files.push({
          id: file.id,
          name: file.name,
          sizeBytes: Number(file.size || 0),
          createdAt: file.createdTime || null,
        });
      }
      pageToken = data.nextPageToken || undefined;
    } while (pageToken);
    return files;
  }

  async downloadBackup(fileId: string, destinationPath: string) {
    const response = await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`);
    if (!response.body) throw new ServiceUnavailableException('Google Drive returned an empty backup file.');
    await pipeline(
      Readable.fromWeb(response.body as any),
      createWriteStream(destinationPath, { mode: 0o600, flags: 'wx' }),
    );
  }

  async deleteBackup(fileId: string) {
    const folderId = await this.ensureFolder();
    const metaResponse = await this.request(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${new URLSearchParams({ fields: 'id,name,parents,trashed' })}`,
    );
    const meta: any = await metaResponse.json();
    if (!meta?.name?.endsWith('.cfbackup') || !(meta.parents || []).includes(folderId)) {
      throw new BadRequestException('That file is not a ComplyFood backup.');
    }
    await this.request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
  }

  private async ensureFolder(): Promise<string> {
    const saved = await this.settings.read();
    if (saved.folderId) return saved.folderId;

    const query = `name = '${BACKUP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const response = await this.request(
      `${DRIVE_API}/files?${new URLSearchParams({ q: query, spaces: 'drive', fields: 'files(id,name)', pageSize: '10' })}`,
    );
    const data: any = await response.json();
    let folderId: string | undefined = data.files?.[0]?.id;
    if (!folderId) {
      const created = await this.request(`${DRIVE_API}/files?fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: BACKUP_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
          appProperties: { complyfoodBackupFolder: '1' },
        }),
      });
      const createdData: any = await created.json();
      folderId = createdData.id;
    }
    if (!folderId) throw new ServiceUnavailableException('Could not create the backup folder in Google Drive.');
    await this.settings.update({ folderId });
    return folderId;
  }

  private async credentialsOrThrow() {
    const credentials = await this.getCredentials();
    if (!credentials.clientId || !credentials.clientSecret) {
      throw new BadRequestException('Add your Google Client ID and Client secret in Settings > Backup first.');
    }
    return credentials;
  }

  private async getAccessToken(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now()) return this.accessToken.value;
    const saved = await this.settings.read();
    if (!saved.refreshToken) throw new BadRequestException('Connect Google Drive in Settings > Backup first.');
    const { clientId, clientSecret } = await this.credentialsOrThrow();
    let response: Response;
    try {
      response = await fetch(OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          refresh_token: saved.refreshToken,
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'refresh_token',
        }).toString(),
      });
    } catch {
      throw new ServiceUnavailableException('Could not reach Google Drive. Check your internet connection, then try again.');
    }
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) {
      if (data.error === 'invalid_grant') {
        throw new BadRequestException('Google Drive sign-in has expired or was revoked. Connect Google Drive again in Settings > Backup.');
      }
      throw new ServiceUnavailableException('Could not sign in to Google Drive. Check your internet connection, then try again.');
    }
    this.accessToken = {
      value: data.access_token,
      expiresAt: Date.now() + Math.max(60, data.expires_in || 3600) * 1000 - 60_000,
    };
    return data.access_token;
  }

  private async request(url: string, init: RequestInit = {}) {
    const token = await this.getAccessToken();
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      throw new ServiceUnavailableException('Could not reach Google Drive. Check your internet connection, then try again.');
    }
    if (!response.ok) {
      if (response.status === 401) this.accessToken = null;
      throw await this.driveError(response, 'complete the request');
    }
    return response;
  }

  private async driveError(response: Response, action: string) {
    let message = '';
    try {
      const data: any = await response.json();
      message = data?.error?.message || data?.error_description || '';
    } catch {
      // Keep the generic message.
    }
    const suffix = message ? ` (${String(message).slice(0, 200)})` : '';
    return new ServiceUnavailableException(`Google Drive could not ${action}${suffix}. Check your internet connection, then try again.`);
  }

  private pruneStates() {
    const now = Date.now();
    for (const [key, value] of this.oauthStates) {
      if (value.expiresAt <= now) this.oauthStates.delete(key);
    }
  }
}
