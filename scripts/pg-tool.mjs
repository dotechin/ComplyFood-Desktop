#!/usr/bin/env node
// Database dump and restore helper for ComplyFood backups.
// Uses the local Docker database when it is running, otherwise pg_dump/psql.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = process.env.COMPLYFOOD_ROOT_DIR?.trim() || resolve(scriptDir, '..');
const composeFile = join(rootDir, 'infra', 'docker-compose.local.yml');
const databaseUrl = process.env.DATABASE_URL || '';

function commandExists(command) {
  const result = spawnSync(command, ['--version'], { stdio: 'ignore' });
  return result.status === 0;
}

function parseDatabaseUrl(value) {
  try {
    const url = new URL(value);
    return {
      user: decodeURIComponent(url.username),
      database: decodeURIComponent(url.pathname.replace(/^\//, '')),
      host: url.hostname,
      port: url.port || '5432',
    };
  } catch {
    return null;
  }
}

function isLocalDockerDatabase(info) {
  return Boolean(
    info &&
      ['127.0.0.1', 'localhost'].includes(info.host) &&
      info.port === '5432' &&
      info.user === 'complyfood' &&
      info.database === 'complyfood',
  );
}

function dockerPostgresRunning() {
  if (!existsSync(composeFile) || !commandExists('docker')) return false;
  const result = spawnSync('docker', ['compose', '-f', composeFile, 'ps', '-q', 'postgres'], {
    cwd: rootDir,
    encoding: 'utf8',
  });
  return result.status === 0 && result.stdout.trim().length > 0;
}

function bundledTool(name) {
  const binDir = process.env.COMPLYFOOD_PG_BIN?.trim();
  if (!binDir) return null;
  const tool = join(binDir, name);
  return existsSync(tool) ? tool : null;
}

function buildPlan(kind) {
  const info = parseDatabaseUrl(databaseUrl);
  if (!info) return null;
  const useDocker = isLocalDockerDatabase(info) && dockerPostgresRunning();
  if (kind === 'dump') {
    const dumpArgs = ['--clean', '--if-exists', '--no-owner', '--no-privileges'];
    const bundledDump = bundledTool('pg_dump');
    if (bundledDump) {
      return {
        command: bundledDump,
        args: ['--dbname', databaseUrl, ...dumpArgs],
        cwd: rootDir,
      };
    }
    if (useDocker) {
      return {
        command: 'docker',
        args: [
          'compose',
          '-f',
          composeFile,
          'exec',
          '-T',
          'postgres',
          'pg_dump',
          '-U',
          'complyfood',
          '-d',
          'complyfood',
          ...dumpArgs,
        ],
        cwd: rootDir,
      };
    }
    if (commandExists('pg_dump')) {
      return {
        command: 'pg_dump',
        args: ['--dbname', databaseUrl, ...dumpArgs],
        cwd: rootDir,
      };
    }
    return null;
  }

  const restoreArgs = ['--single-transaction', '-v', 'ON_ERROR_STOP=1'];
  const bundledPsql = bundledTool('psql');
  if (bundledPsql) {
    return {
      command: bundledPsql,
      args: ['--dbname', databaseUrl, ...restoreArgs],
      cwd: rootDir,
    };
  }
  if (useDocker) {
    return {
      command: 'docker',
      args: [
        'compose',
        '-f',
        composeFile,
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        'complyfood',
        '-d',
        'complyfood',
        ...restoreArgs,
      ],
      cwd: rootDir,
    };
  }
  if (commandExists('psql')) {
    return {
      command: 'psql',
      args: ['--dbname', databaseUrl, ...restoreArgs],
      cwd: rootDir,
    };
  }
  return null;
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const mode = process.argv[2];
if (!['dump', 'restore'].includes(mode)) {
  fail('Usage: node scripts/pg-tool.mjs dump|restore');
}
const plan = buildPlan(mode);
if (!plan) {
  fail(
    mode === 'dump'
      ? 'No database dump tool found. Start ComplyFood with ./start-complyfood.sh, or install PostgreSQL client tools (pg_dump).'
      : 'No database restore tool found. Start ComplyFood with ./start-complyfood.sh, or install PostgreSQL client tools (psql).',
  );
}

if (mode === 'dump') {
  const child = spawn(plan.command, plan.args, { cwd: plan.cwd, stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('error', (error) => fail(`Could not run ${plan.command}: ${error.message}`));
  child.on('close', (code) => process.exit(code ?? 1));
} else {
  const child = spawn(plan.command, plan.args, { cwd: plan.cwd, stdio: ['pipe', 'inherit', 'inherit'] });
  child.on('error', (error) => fail(`Could not run ${plan.command}: ${error.message}`));
  child.stdin.write('DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n');
  process.stdin.pipe(child.stdin);
  process.stdin.on('error', () => {
    // Ignore broken pipe if psql stops early.
  });
  child.on('close', (code) => process.exit(code ?? 1));
}
