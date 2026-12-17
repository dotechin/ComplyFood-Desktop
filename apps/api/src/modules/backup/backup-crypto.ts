import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { appendFile, open, stat, unlink } from 'fs/promises';
import { pipeline } from 'stream/promises';

export const BACKUP_MAGIC = Buffer.from('CFBACKUP1', 'ascii');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
export const BACKUP_HEADER_BYTES = BACKUP_MAGIC.length + SALT_BYTES + IV_BYTES;
const SCRYPT_OPTIONS = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

function deriveKey(password: string, salt: Buffer) {
  return scryptSync(password.normalize('NFKC'), salt, 32, SCRYPT_OPTIONS);
}

async function removeIfExists(path: string) {
  try {
    await unlink(path);
  } catch {
    // Best-effort cleanup only.
  }
}

/** Encrypt a backup archive into a self-contained .cfbackup file. */
export async function encryptBackupFile(sourcePath: string, destinationPath: string, password: string) {
  if (!password) throw new Error('A backup password is required.');

  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const header = Buffer.concat([BACKUP_MAGIC, salt, iv]);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  cipher.setAAD(BACKUP_MAGIC);
  const output = createWriteStream(destinationPath, { mode: 0o600, flags: 'wx' });

  try {
    await new Promise<void>((resolve, reject) => {
      output.write(header, (error) => (error ? reject(error) : resolve()));
    });
    await pipeline(createReadStream(sourcePath), cipher, output);
    await appendFile(destinationPath, cipher.getAuthTag(), { mode: 0o600 });
  } catch (error) {
    output.destroy();
    await removeIfExists(destinationPath);
    throw error;
  }
}

/** Decrypt and authenticate a .cfbackup file. Throws if the password or file is wrong. */
export async function decryptBackupFile(sourcePath: string, destinationPath: string, password: string) {
  if (!password) throw new Error('A backup password is required.');

  let info;
  try {
    info = await stat(sourcePath);
  } catch {
    throw new Error('Backup file not found.');
  }
  if (info.size <= BACKUP_HEADER_BYTES + TAG_BYTES) {
    throw new Error('Not a valid ComplyFood backup file.');
  }

  const header = Buffer.alloc(BACKUP_HEADER_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  const handle = await open(sourcePath, 'r');
  try {
    await handle.read(header, 0, BACKUP_HEADER_BYTES, 0);
    await handle.read(tag, 0, TAG_BYTES, info.size - TAG_BYTES);
  } finally {
    await handle.close();
  }

  if (!header.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) {
    throw new Error('Not a valid ComplyFood backup file.');
  }

  const salt = header.subarray(BACKUP_MAGIC.length, BACKUP_MAGIC.length + SALT_BYTES);
  const iv = header.subarray(BACKUP_MAGIC.length + SALT_BYTES, BACKUP_HEADER_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  decipher.setAAD(BACKUP_MAGIC);
  decipher.setAuthTag(tag);

  try {
    await pipeline(
      createReadStream(sourcePath, { start: BACKUP_HEADER_BYTES, end: info.size - TAG_BYTES - 1 }),
      decipher,
      createWriteStream(destinationPath, { mode: 0o600, flags: 'wx' }),
    );
  } catch {
    await removeIfExists(destinationPath);
    throw new Error('Cannot open the backup. The password is wrong, or the file is damaged.');
  }
}
