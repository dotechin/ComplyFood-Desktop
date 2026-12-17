import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  createBackupArchive,
  extractBackupArchive,
  listArchiveEntries,
  readManifestFromArchive,
  validateArchiveEntries,
} from './backup-archive';

describe('backup archive', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cfbackup-archive-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('packs the manifest, database dump and documents folder and unpacks them', async () => {
    const stageDir = join(dir, 'stage');
    const documentsDir = join(dir, 'documents');
    const archivePath = join(dir, 'archive.tgz');
    await mkdir(stageDir);
    await mkdir(join(documentsDir, 'org-1'), { recursive: true });
    await writeFile(
      join(stageDir, 'manifest.json'),
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: BACKUP_FORMAT_VERSION,
        createdAt: '2026-12-17T10:00:00.000Z',
        appVersion: '0.1.0',
        databaseBytes: 100,
        documentsCount: 2,
        documentsBytes: 22,
      }),
    );
    await writeFile(join(stageDir, 'database.sql'), '-- test database dump\nSELECT 1;\n');
    await writeFile(join(documentsDir, 'org-1', 'note.txt'), 'hello');
    await writeFile(join(documentsDir, 'org-1', 'plan.pdf'), 'pdf-bytes');

    await createBackupArchive({ stageDir, documentsDir, archivePath });
    const entries = await listArchiveEntries(archivePath);
    expect(entries).toEqual(
      expect.arrayContaining(['manifest.json', 'database.sql', 'documents/org-1/note.txt', 'documents/org-1/plan.pdf']),
    );

    const manifest = await readManifestFromArchive(archivePath);
    expect(manifest.createdAt).toBe('2026-12-17T10:00:00.000Z');
    expect(manifest.documentsCount).toBe(2);

    const extracted = join(dir, 'extracted');
    await extractBackupArchive(archivePath, extracted);
    expect(await readFile(join(extracted, 'database.sql'), 'utf8')).toContain('SELECT 1');
    expect(await readFile(join(extracted, 'documents', 'org-1', 'note.txt'), 'utf8')).toBe('hello');
  });

  it('rejects unsafe or unexpected archive paths', () => {
    expect(() => validateArchiveEntries(['manifest.json', 'database.sql', 'documents/a.txt'])).not.toThrow();
    expect(() => validateArchiveEntries(['../outside.txt'])).toThrow('invalid path');
    expect(() => validateArchiveEntries(['/etc/passwd'])).toThrow('invalid path');
    expect(() => validateArchiveEntries(['documents/../../outside.txt'])).toThrow('invalid path');
    expect(() => validateArchiveEntries(['documents/../evil.txt'])).toThrow('invalid path');
    expect(() => validateArchiveEntries(['unexpected.txt'])).toThrow('unexpected file');
    expect(() => validateArchiveEntries(['documents\\..\\bad.txt'])).toThrow('invalid path');
  });
});
