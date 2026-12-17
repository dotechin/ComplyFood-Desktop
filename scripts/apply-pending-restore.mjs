#!/usr/bin/env node
// Finishes a restore requested from the app. Runs before the API starts.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = process.env.COMPLYFOOD_ROOT_DIR?.trim() || resolve(scriptDir, '..');
const dataDir = process.env.COMPLYFOOD_DATA_DIR?.trim() || join(homedir(), '.local', 'share', 'complyfood');
const documentsDir = process.env.DOCUMENTS_DIR?.trim() || join(dataDir, 'documents');
const restoreRoot = join(dataDir, 'restore');
const pendingDir = join(restoreRoot, 'pending');
const manifestPath = join(pendingDir, 'manifest.json');
const databasePath = join(pendingDir, 'database.sql');
const extractedDocumentsDir = join(pendingDir, 'documents');

async function main() {
  if (!existsSync(manifestPath)) return;
  if (!existsSync(databasePath)) throw new Error('The pending restore is missing its database file.');

  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    throw new Error('The pending restore manifest is not valid.');
  }
  if (manifest?.format !== 'complyfood-backup' || manifest?.version !== 1) {
    throw new Error('The pending restore is not a supported ComplyFood backup.');
  }

  process.stdout.write('Restoring the database...\n');
  await runRestore(databasePath);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (existsSync(documentsDir)) {
    await rename(documentsDir, join(restoreRoot, `previous-documents-${stamp}`));
  }
  await mkdir(dirname(documentsDir), { recursive: true });
  if (existsSync(extractedDocumentsDir)) {
    await rename(extractedDocumentsDir, documentsDir);
  } else {
    await mkdir(documentsDir, { recursive: true });
  }

  await writeFile(
    join(restoreRoot, 'last-restore.json'),
    JSON.stringify({ restoredAt: new Date().toISOString(), manifest }, null, 2),
    { mode: 0o600 },
  );
  await rm(pendingDir, { recursive: true, force: true });
  process.stdout.write('Restore complete.\n');
}

function runRestore(databasePath) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [join(rootDir, 'scripts', 'pg-tool.mjs'), 'restore'], {
      env: { ...process.env, COMPLYFOOD_ROOT_DIR: rootDir, COMPLYFOOD_DATA_DIR: dataDir, DOCUMENTS_DIR: documentsDir },
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    const input = createReadStream(databasePath);
    input.on('error', (error) => {
      child.kill('SIGTERM');
      reject(error);
    });
    child.stdin.on('error', () => {
      // psql may close its input early on an error; the exit code reports it.
    });
    input.pipe(child.stdin);
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error('The database restore failed. The previous database was kept.'));
    });
  });
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
