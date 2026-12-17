import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { BACKUP_MAGIC, decryptBackupFile, encryptBackupFile } from './backup-crypto';

describe('backup encryption', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cfbackup-crypto-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('encrypts and decrypts the archive with the same password', async () => {
    const source = join(dir, 'archive.tgz');
    const encrypted = join(dir, 'backup.cfbackup');
    const restored = join(dir, 'restored.tgz');
    const data = Buffer.from('ComplyFood backup content '.repeat(5000));
    await writeFile(source, data);

    await encryptBackupFile(source, encrypted, 'a strong backup password');
    const encryptedFile = await readFile(encrypted);
    expect(encryptedFile.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)).toBe(true);
    expect(encryptedFile.includes(Buffer.from('ComplyFood backup content'))).toBe(false);

    await decryptBackupFile(encrypted, restored, 'a strong backup password');
    expect(await readFile(restored)).toEqual(data);
  });

  it('rejects a wrong password and removes the partial output', async () => {
    const source = join(dir, 'archive.tgz');
    const encrypted = join(dir, 'backup.cfbackup');
    const restored = join(dir, 'restored.tgz');
    await writeFile(source, Buffer.alloc(2048, 7));

    await encryptBackupFile(source, encrypted, 'correct password');
    await expect(decryptBackupFile(encrypted, restored, 'wrong password')).rejects.toThrow(
      'Cannot open the backup',
    );
    await expect(readFile(restored)).rejects.toThrow();
  });

  it('rejects a damaged backup file', async () => {
    const source = join(dir, 'archive.tgz');
    const encrypted = join(dir, 'backup.cfbackup');
    const restored = join(dir, 'restored.tgz');
    await writeFile(source, Buffer.alloc(4096, 3));

    await encryptBackupFile(source, encrypted, 'correct password');
    const bytes = await readFile(encrypted);
    bytes[bytes.length - 20] ^= 0xff;
    await writeFile(encrypted, bytes);

    await expect(decryptBackupFile(encrypted, restored, 'correct password')).rejects.toThrow(
      'Cannot open the backup',
    );
  });
});
