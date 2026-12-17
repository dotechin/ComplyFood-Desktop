import { MigrationInterface, QueryRunner } from 'typeorm';

export class SimpleHaccpMode1000000000008 implements MigrationInterface {
  name = 'SimpleHaccpMode1000000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS simple_haccp_profiles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        org_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
        business_type VARCHAR NOT NULL,
        asl VARCHAR NOT NULL,
        responsible_person VARCHAR,
        serves_pastries BOOLEAN NOT NULL DEFAULT TRUE,
        serves_kitchen_dishes BOOLEAN NOT NULL DEFAULT FALSE,
        appliances JSONB NOT NULL DEFAULT '[]'::jsonb,
        notes TEXT,
        setup_completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS simple_haccp_profiles;');
  }
}
