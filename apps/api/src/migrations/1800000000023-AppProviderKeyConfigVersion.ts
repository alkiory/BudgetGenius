import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Finny records key health after each prompt. The row's timestamp cannot
 * scope those writes (PostgreSQL keeps microseconds, a JS `Date` only
 * milliseconds, so an equality match can miss), so the configuration gets
 * its own revision that only changes when the endpoint or credential does.
 */
export class AppProviderKeyConfigVersion1800000000023
  implements MigrationInterface
{
  name = 'AppProviderKeyConfigVersion1800000000023';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        ADD COLUMN IF NOT EXISTS "configVersion" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        DROP COLUMN IF EXISTS "configVersion"
    `);
  }
}
