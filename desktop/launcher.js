'use strict';
// Starts and stops the parts of ComplyFood that run behind the desktop window:
// the local database, the API, and the web app.
// This file uses plain Node.js only, so it can also be tested headless:
//   node desktop/launcher.js

const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const APP_URL = 'http://localhost:3000';
const API_URL = 'http://127.0.0.1:4000';
const WEB_PORT = 3000;
const API_PORT = 4000;
const DB_NAME = 'complyfood';
const DB_USER = 'complyfood';
const DB_PASSWORD = 'complyfood_local';
const DB_PORT = 5432;

const state = { api: null, web: null, pgBin: null, pgData: null };

function configDir() {
  return process.env.COMPLYFOOD_CONFIG_DIR || path.join(os.homedir(), '.config', 'complyfood');
}

function dataDir() {
  return process.env.COMPLYFOOD_DATA_DIR || path.join(os.homedir(), '.local', 'share', 'complyfood');
}

function logDir() {
  return path.join(dataDir(), 'logs');
}

function runtimeDir() {
  if (process.env.COMPLYFOOD_RUNTIME_DIR) return process.env.COMPLYFOOD_RUNTIME_DIR;
  if (process.resourcesPath) return path.join(process.resourcesPath, 'runtime');
  return path.join(__dirname, 'runtime-stage');
}

function nodeCommand() {
  // In Electron, the app binary can run as a normal Node.js program with this flag.
  return process.execPath;
}

function parseEnvFile(text) {
  const values = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function ensureSettings() {
  const dir = configDir();
  const data = dataDir();
  const settingsFile = path.join(dir, 'complyfood.env');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(data, { recursive: true });
  let created = false;
  if (!fs.existsSync(settingsFile)) {
    const secretOne = crypto.randomBytes(32).toString('hex');
    const secretTwo = crypto.randomBytes(32).toString('hex');
    const content = [
      '# ComplyFood local settings. Created automatically on first start.',
      '# Keep this file private.',
      `DATABASE_URL="postgres://${DB_USER}:${DB_PASSWORD}@127.0.0.1:${DB_PORT}/${DB_NAME}"`,
      `JWT_SECRET="${secretOne}"`,
      `PASSWORD_RESET_TOKEN_SALT="${secretTwo}"`,
      'JWT_EXPIRES_IN="7d"',
      `WEB_URL="${APP_URL}"`,
      'STORAGE_DRIVER="local"',
      `DOCUMENTS_DIR="${path.join(data, 'documents')}"`,
      `NEXT_PUBLIC_API_URL="${API_URL}"`,
      'AUTO_MIGRATE="true"',
      '',
    ].join('\n');
    fs.writeFileSync(settingsFile, content, { mode: 0o600 });
    created = true;
  }
  try {
    fs.chmodSync(settingsFile, 0o600);
  } catch {
    // Best effort only.
  }
  const settings = parseEnvFile(fs.readFileSync(settingsFile, 'utf8'));
  const defaults = {
    DATABASE_URL: `postgres://${DB_USER}:${DB_PASSWORD}@127.0.0.1:${DB_PORT}/${DB_NAME}`,
    JWT_SECRET: crypto.randomBytes(32).toString('hex'),
    PASSWORD_RESET_TOKEN_SALT: crypto.randomBytes(32).toString('hex'),
    JWT_EXPIRES_IN: '7d',
    WEB_URL: APP_URL,
    STORAGE_DRIVER: 'local',
    DOCUMENTS_DIR: path.join(data, 'documents'),
    NEXT_PUBLIC_API_URL: API_URL,
    AUTO_MIGRATE: 'true',
  };
  return { settings: { ...defaults, ...settings }, created, settingsFile };
}

function findPostgresBin() {
  const candidates = [];
  if (process.env.COMPLYFOOD_PG_BIN) candidates.push(process.env.COMPLYFOOD_PG_BIN);
  candidates.push(path.join(runtimeDir(), 'pg', 'usr', 'lib', 'postgresql', '16', 'bin'));
  const systemBase = '/usr/lib/postgresql';
  if (fs.existsSync(systemBase)) {
    const versions = fs
      .readdirSync(systemBase)
      .filter((name) => /^\d+$/.test(name))
      .sort((a, b) => Number(b) - Number(a));
    for (const version of versions) candidates.push(path.join(systemBase, version, 'bin'));
  }
  const needed = ['initdb', 'pg_ctl', 'postgres', 'psql', 'pg_dump'];
  for (const dir of candidates) {
    if (needed.every((name) => fs.existsSync(path.join(dir, name)))) return dir;
  }
  return null;
}

function pgEnv() {
  return { ...process.env, PGPASSWORD: DB_PASSWORD, PGCLIENTENCODING: 'UTF8' };
}

function isPostgresRunning(pgBin, pgData) {
  const result = spawnSync(path.join(pgBin, 'pg_ctl'), ['-D', pgData, 'status'], {
    env: pgEnv(),
    stdio: 'ignore',
    timeout: 15000,
  });
  return result.status === 0;
}

function tailFile(file, lines = 12) {
  try {
    const content = fs.readFileSync(file, 'utf8').trim();
    if (!content) return '';
    const parts = content.split(/\r?\n/);
    return '\n' + parts.slice(-lines).join('\n');
  } catch {
    return '';
  }
}

function checkPort(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (inUse) => {
      socket.destroy();
      resolve(inUse);
    };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(1500, () => done(false));
  });
}

function composeFile() {
  return path.join(runtimeDir(), 'infra', 'docker-compose.local.yml');
}

function dockerAvailable() {
  const info = spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 15000 });
  return info.status === 0;
}

function dockerCompose(args, options = {}) {
  return spawnSync('docker', ['compose', '-f', composeFile(), ...args], {
    encoding: 'utf8',
    timeout: options.timeout ?? 60000,
    ...options,
  });
}


function dockerPostgresExists() {
  if (!fs.existsSync(composeFile()) || !dockerAvailable()) return false;
  const result = dockerCompose(['ps', '-a', '-q', 'postgres']);
  return result.status === 0 && result.stdout.trim().length > 0;
}

function dockerPostgresRunning() {
  if (!fs.existsSync(composeFile()) || !dockerAvailable()) return false;
  const result = dockerCompose(['ps', '-q', 'postgres']);
  return result.status === 0 && result.stdout.trim().length > 0;
}

function stopDockerPostgres() {
  if (!dockerPostgresRunning()) return;
  dockerCompose(['stop', 'postgres'], { timeout: 60000 });
}

function exportFromDocker(target) {
  const fd = fs.openSync(target, 'w', 0o600);
  let result;
  try {
    result = dockerCompose(
      ['exec', '-T', 'postgres', 'pg_dump', '-U', DB_USER, '-d', DB_NAME, '--clean', '--if-exists', '--no-owner', '--no-privileges'],
      { stdio: ['ignore', fd, 'inherit'], timeout: 120000, encoding: null },
    );
  } finally {
    fs.closeSync(fd);
  }
  if (result.status !== 0 || fs.statSync(target).size === 0) {
    throw new Error('Could not copy your data from the earlier Docker database. Start Docker, then try again.');
  }
  const stop = dockerCompose(['stop', 'postgres'], { timeout: 60000 });
  if (stop.status !== 0) {
    throw new Error(
      'Could not stop the earlier Docker database. Stop it with "docker stop complyfood-local-postgres-1", then try again.',
    );
  }
}

function runTool(binDir, name, args, options = {}) {
  return spawnSync(path.join(binDir, name), args, {
    encoding: 'utf8',
    env: pgEnv(),
    timeout: options.timeout ?? 120000,
  });
}

function runPsql(binDir, database, args) {
  return runTool(binDir, 'psql', ['-h', '127.0.0.1', '-p', String(DB_PORT), '-U', DB_USER, '-d', database, ...args]);
}

async function ensurePostgres(ctx) {
  const data = dataDir();
  const pgData = path.join(data, 'postgres');
  const socketDir = path.join(data, 'postgres-run');
  const logFile = path.join(logDir(), 'postgres.log');
  fs.mkdirSync(socketDir, { recursive: true, mode: 0o700 });
  state.pgBin = ctx.pgBin;
  state.pgData = pgData;

  const initialized = fs.existsSync(path.join(pgData, 'PG_VERSION'));
  if (!initialized) {
    ctx.onStatus('Preparing the local database (first start only)…');
    let importFile = '';
    if (dockerPostgresExists()) {
      ctx.onStatus('Copying your data from the earlier Docker database…');
      if (!dockerPostgresRunning()) {
        dockerCompose(['start', 'postgres'], { timeout: 60000 });
        for (let attempt = 0; attempt < 30; attempt += 1) {
          const ready = dockerCompose(['exec', '-T', 'postgres', 'pg_isready', '-U', DB_USER, '-d', DB_NAME], {
            stdio: 'ignore',
            timeout: 10000,
          });
          if (ready.status === 0) break;
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
      importFile = path.join(data, 'postgres-import.sql');
      exportFromDocker(importFile);
    }
    try {
      fs.mkdirSync(pgData, { recursive: true, mode: 0o700 });
      const passwordFile = path.join(socketDir, 'initdb-password');
      fs.writeFileSync(passwordFile, `${DB_PASSWORD}\n`, { mode: 0o600 });
      let init;
      try {
        init = runTool(ctx.pgBin, 'initdb', [
          '-D',
          pgData,
          '-U',
          DB_USER,
          '--pwfile',
          passwordFile,
          '--auth-host=scram-sha-256',
          '--auth-local=trust',
          '-E',
          'UTF8',
          '--no-instructions',
        ]);
      } finally {
        fs.rmSync(passwordFile, { force: true });
      }
      if (init.status !== 0) {
        throw new Error(`Could not create the local database.${tailFile(logFile) || '\n' + (init.stderr || '').trim()}`);
      }
    } catch (error) {
      fs.rmSync(pgData, { recursive: true, force: true });
      throw error;
    }
  }

  if (!isPostgresRunning(ctx.pgBin, pgData)) {
    ctx.onStatus('Starting the local database…');
    if ((await checkPort(DB_PORT)) && dockerPostgresRunning()) {
      stopDockerPostgres();
    }
    const start = runTool(
      ctx.pgBin,
      'pg_ctl',
      [
        '-D',
        pgData,
        '-l',
        logFile,
        '-o',
        `-p ${DB_PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${socketDir}`,
        '-w',
        '-t',
        '60',
        'start',
      ],
      { timeout: 90000 },
    );
    if (start.status !== 0) {
      throw new Error(`The local database did not start.${tailFile(logFile)}`);
    }
  }

  if (!initialized) {
    const create = runPsql(ctx.pgBin, 'postgres', [
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};`,
    ]);
    if (create.status !== 0) {
      await stopPostgresOnly();
      fs.rmSync(pgData, { recursive: true, force: true });
      throw new Error(`Could not create the ComplyFood database.${tailFile(logFile) || '\n' + (create.stderr || '').trim()}`);
    }
  }

  const importFile = path.join(data, 'postgres-import.sql');
  if (fs.existsSync(importFile)) {
    ctx.onStatus('Importing your data into the local database…');
    const imported = runPsql(ctx.pgBin, DB_NAME, ['-v', 'ON_ERROR_STOP=1', '-f', importFile]);
    if (imported.status !== 0) {
      await stopPostgresOnly();
      fs.rmSync(pgData, { recursive: true, force: true });
      throw new Error(`Could not import your earlier data.${tailFile(logFile) || '\n' + (imported.stderr || '').trim()}`);
    }
    fs.rmSync(importFile, { force: true });
  }
}

async function stopPostgresOnly() {
  if (!state.pgBin || !state.pgData) return;
  if (isPostgresRunning(state.pgBin, state.pgData)) {
    runTool(state.pgBin, 'pg_ctl', ['-D', state.pgData, '-m', 'fast', '-w', '-t', '30', 'stop'], { timeout: 45000 });
  }
  state.pgBin = null;
  state.pgData = null;
}

function runAsync(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (data) => {
      output += data;
    });
    child.stderr.on('data', (data) => {
      output += data;
    });
    child.on('error', (error) => resolve({ code: 1, output: `${output}${error.message}` }));
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
  });
}

function waitForUrl(url, child, name, timeoutMs) {
  return new Promise((resolve, reject) => {
    const logFile = path.join(logDir(), `${name}.log`);
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    let timer = null;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const attempt = () => {
      if (settled) return;
      if (child.exitCode !== null) {
        finish(new Error(`The ${name === 'api' ? 'API' : 'web app'} stopped before it was ready.${tailFile(logFile)}`));
        return;
      }
      const request = http.get(url, (response) => {
        response.resume();
        finish();
      });
      request.setTimeout(2000, () => request.destroy());
      request.on('error', () => {
        if (Date.now() > deadline) {
          finish(new Error(`The ${name === 'api' ? 'API' : 'web app'} did not start in time.${tailFile(logFile)}`));
        } else {
          timer = setTimeout(attempt, 500);
        }
      });
    };
    attempt();
  });
}

function startLoggedChild(command, args, options, logFile) {
  const fd = fs.openSync(logFile, 'a');
  try {
    return spawn(command, args, { ...options, stdio: ['ignore', fd, fd] });
  } finally {
    fs.closeSync(fd);
  }
}

async function startComplyFood({ onStatus = () => {} } = {}) {
  const data = dataDir();
  const logs = logDir();
  fs.mkdirSync(logs, { recursive: true });
  fs.mkdirSync(path.join(data, 'documents'), { recursive: true });
  fs.mkdirSync(path.join(data, 'cache'), { recursive: true });

  if (await checkPort(WEB_PORT)) {
    throw new Error('Port 3000 is already in use by another program. Close that program, then try again.');
  }
  if (await checkPort(API_PORT)) {
    throw new Error('Port 4000 is already in use by another program. Close that program, then try again.');
  }

  const pgBin = findPostgresBin();
  if (!pgBin) {
    throw new Error('The database program is missing from this installation. Install ComplyFood again.');
  }

  const { settings } = ensureSettings();
  const runtime = runtimeDir();
  const documentsDir = settings.DOCUMENTS_DIR || path.join(data, 'documents');
  fs.mkdirSync(documentsDir, { recursive: true });

  const baseEnv = {
    ...process.env,
    ...settings,
    COMPLYFOOD_CONFIG_DIR: configDir(),
    COMPLYFOOD_DATA_DIR: data,
    COMPLYFOOD_ROOT_DIR: runtime,
    COMPLYFOOD_PG_BIN: pgBin,
    COMPLYFOOD_NO_BROWSER: '1',
    DOCUMENTS_DIR: documentsDir,
    AUTO_MIGRATE: 'true',
    NEXT_PUBLIC_API_URL: API_URL,
    ELECTRON_RUN_AS_NODE: '1',
  };

  try {
    await ensurePostgres({ pgBin, onStatus });

    if (fs.existsSync(path.join(data, 'restore', 'pending', 'manifest.json'))) {
      onStatus('Finishing the data restore…');
      const restored = await runAsync(
        nodeCommand(),
        [path.join(runtime, 'scripts', 'apply-pending-restore.mjs')],
        { cwd: runtime, env: baseEnv },
      );
      if (restored.code !== 0) {
        throw new Error(`Could not finish the data restore. The previous data was kept.\n${restored.output.trim()}`);
      }
    }

    onStatus('Updating the database and starting the API…');
    state.api = startLoggedChild(
      nodeCommand(),
      ['dist/main'],
      { cwd: path.join(runtime, 'api'), env: { ...baseEnv, PORT: String(API_PORT) } },
      path.join(logs, 'api.log'),
    );
    await waitForUrl(`${API_URL}/api/v1/auth/me`, state.api, 'api', 120000);

    onStatus('Starting the web app…');
    state.web = startLoggedChild(
      nodeCommand(),
      ['apps/web/server.js'],
      {
        cwd: path.join(runtime, 'web'),
        env: { ...baseEnv, PORT: String(WEB_PORT), HOSTNAME: '127.0.0.1' },
      },
      path.join(logs, 'web.log'),
    );
    await waitForUrl(`${APP_URL}/login`, state.web, 'web', 90000);
  } catch (error) {
    await stopComplyFood();
    throw error;
  }
}

async function stopComplyFood() {
  const children = [state.web, state.api];
  state.web = null;
  state.api = null;
  for (const child of children) {
    if (!child || child.exitCode !== null) continue;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // The process may already be gone.
        }
        resolve();
      }, 5000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        child.kill('SIGTERM');
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }
  await stopPostgresOnly();
}

module.exports = { startComplyFood, stopComplyFood, configDir, dataDir, logDir };

if (require.main === module) {
  // Headless helper for checks: start the app parts, print READY, stop on Ctrl+C.
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    await stopComplyFood();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  startComplyFood({ onStatus: (message) => console.log(message) })
    .then(() => console.log(`READY ${APP_URL}`))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
