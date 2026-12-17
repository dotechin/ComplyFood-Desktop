import { SimpleHaccpMode1000000000008 } from './1000000000008-SimpleHaccpMode';

describe('SimpleHaccpMode migration', () => {
  it('creates one simple HACCP profile per organization', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const migration = new SimpleHaccpMode1000000000008();

    await migration.up({ query } as any);

    const sql = query.mock.calls[0][0] as string;
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS simple_haccp_profiles');
    expect(sql).toContain('org_id UUID NOT NULL UNIQUE');
    expect(sql).toContain('serves_kitchen_dishes BOOLEAN NOT NULL DEFAULT FALSE');
  });

  it('removes only the simple HACCP profile table on rollback', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const migration = new SimpleHaccpMode1000000000008();

    await migration.down({ query } as any);

    expect(query.mock.calls[0][0]).toContain('DROP TABLE IF EXISTS simple_haccp_profiles');
  });
});
