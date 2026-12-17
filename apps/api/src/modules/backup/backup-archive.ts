import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { mkdir, readFile, readdir, stat, symlink } from 'fs/promises';
import { createWriteStream } from 'fs';
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'path';
import { pipeline } from 'stream/promises';

export const BACKUP_FORMAT = 'complyfood-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_FORMAT_VERSION;
  createdAt: string;
  appVersion: string;
  databaseBytes: number;
  documentsCount: number;
  documentsBytes: number;
}

export function resolveRootDir(): string {
  if (process.env.COMPLYFOOD_ROOT_DIR?.trim()) return resolve(process.env.COMPLYFOOD_ROOT_DIR.trim());
  let current = resolve(process.cwd());
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(current, 'scripts', 'pg-tool.mjs')) && existsSync(join(current, 'infra', 'docker-compose.local.yml'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(process.cwd());
}

function run(command: string, args: string[]) {
  return new Promise<{ stdout: string; stderr: string }>((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `${command} failed with exit code ${code}.`));
      } else {
        resolvePromise({ stdout, stderr });
      }
    });
  });
}

export async function countDocumentFiles(directory: string): Promise<{ count: number; bytes: number }> {
  let count = 0;
  let bytes = 0;
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return { count: 0, bytes: 0 };
    }
    throw error;
  }
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = await countDocumentFiles(fullPath);
      count += nested.count;
      bytes += nested.bytes;
    } else if (entry.isFile()) {
      count += 1;
      bytes += (await stat(fullPath)).size;
    }
  }
  return { count, bytes };
}

export function parseManifest(raw: string): BackupManifest {
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('The backup manifest is not valid.');
  }
  if (
    parsed?.format !== BACKUP_FORMAT ||
    parsed?.version !== BACKUP_FORMAT_VERSION ||
    typeof parsed?.createdAt !== 'string' ||
    Number.isNaN(Date.parse(parsed.createdAt))
  ) {
    throw new Error('This file is not a supported ComplyFood backup.');
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_FORMAT_VERSION,
    createdAt: parsed.createdAt,
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : 'unknown',
    databaseBytes: Number(parsed.databaseBytes) || 0,
    documentsCount: Number(parsed.documentsCount) || 0,
    documentsBytes: Number(parsed.documentsBytes) || 0,
  };
}

export async function readManifestFile(path: string): Promise<BackupManifest> {
  return parseManifest(await readFile(path, 'utf8'));
}

export function validateArchiveEntries(entries: string[]) {
  for (const rawEntry of entries) {
    const entry = rawEntry.replace(/^\.\//, '');
    if (!entry || entry === '.') continue;
    const normalized = normalize(entry);
    if (
      isAbsolute(entry) ||
      entry.startsWith('/') ||
      entry.includes('\\') ||
      entry.split('/').includes('..') ||
      normalized === '..' ||
      normalized.startsWith(`..${sep}`) ||
      isAbsolute(normalized)
    ) {
      throw new Error('The backup archive contains an invalid path.');
    }
    const allowed =
      normalized === 'manifest.json' ||
      normalized === 'database.sql' ||
      normalized === 'documents' ||
      normalized === 'documents/' ||
      normalized.startsWith(`documents${sep}`);
    if (!allowed) {
      throw new Error('The backup archive contains an unexpected file.');
    }
  }
}

export async function createBackupArchive(options: { stageDir: string; documentsDir: string; archivePath: string }) {
  const { stageDir, documentsDir, archivePath } = options;
  await symlink(documentsDir, join(stageDir, 'documents'), 'dir');
  await run('tar', ['-czhf', archivePath, '-C', stageDir, 'manifest.json', 'database.sql', 'documents']);
}

export async function listArchiveEntries(archivePath: string) {
  const { stdout } = await run('tar', ['-tzf', archivePath]);
  const entries = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  validateArchiveEntries(entries);
  return entries.map((entry) => entry.replace(/^\.\//, ''));
}

export async function readManifestFromArchive(archivePath: string): Promise<BackupManifest> {
  await listArchiveEntries(archivePath);
  const { stdout } = await run('tar', ['-xOzf', archivePath, 'manifest.json']);
  return parseManifest(stdout);
}

export async function extractBackupArchive(archivePath: string, destinationDir: string) {
  await listArchiveEntries(archivePath);
  await mkdir(destinationDir, { recursive: true, mode: 0o700 });
  await run('tar', [
    '-xzf',
    archivePath,
    '-C',
    destinationDir,
    '--no-same-owner',
    '--no-same-permissions',
  ]);
  if (!existsSync(join(destinationDir, 'manifest.json')) || !existsSync(join(destinationDir, 'database.sql'))) {
    throw new Error('The backup archive is incomplete.');
  }
}

export async function dumpDatabaseToFile(destinationPath: string) {
  const rootDir = resolveRootDir();
  const helperPath = join(rootDir, 'scripts', 'pg-tool.mjs');
  if (!existsSync(helperPath)) throw new Error('The database backup helper is missing from this installation.');

  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(process.execPath, [helperPath, 'dump'], {
      env: { ...process.env, COMPLYFOOD_ROOT_DIR: rootDir },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    const streamPromise = pipeline(child.stdout, createWriteStream(destinationPath, { mode: 0o600, flags: 'wx' }));
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      if (!child.killed) child.kill('SIGTERM');
      reject(error);
    };
    child.on('error', (error) => fail(error));
    child.on('close', async (code) => {
      if (settled) return;
      try {
        await streamPromise;
      } catch (error) {
        fail(error instanceof Error ? error : new Error('Could not write the database dump.'));
        return;
      }
      if (code !== 0) {
        fail(new Error(stderr.trim() || `The database dump failed with exit code ${code}.`));
        return;
      }
      settled = true;
      resolvePromise();
    });
  });
}
