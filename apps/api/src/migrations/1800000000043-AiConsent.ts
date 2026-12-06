import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Epic 12 / 12.4 — Finny used to send financial context to an external
 * provider on every prompt, with no specific consent. These columns record
 * the decision (and the version of the text the user accepted) so the service
 * can refuse to send anything until it exists.
 *
 * `aiConsent` starts false for every existing row on purpose: silence is not
 * consent, so the next Finny prompt asks the user to opt in instead of
 * inheriting a permission they never gave.
 */
export class AiConsent1800000000043 implements MigrationInterface {
  name = 'AiConsent1800000000043';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "aiConsent" boolean NOT NULL DEFAULT false
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "aiConsentAt" timestamp with time zone
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "aiConsentVersion" character varying(32)
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "aiConsentVersion"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "aiConsentAt"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "aiConsent"
    `);
  }
}
