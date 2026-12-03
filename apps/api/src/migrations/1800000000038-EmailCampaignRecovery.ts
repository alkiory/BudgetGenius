import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 5.2 follow-up.
 *
 * `sendingStartedAt` records when the dispatcher claimed a campaign. Without
 * it, a process that died mid-send left the row in `sending` forever with no
 * way to tell "still working" from "abandoned". The backoffice can release a
 * campaign only once that timestamp is old enough that a live run would have
 * finished.
 *
 * `subjectEn`/`bodyEn` are the optional English copy: recipients whose
 * `user_settings.locale` is English get it, everyone else keeps the default
 * (Spanish) content.
 */
export class EmailCampaignRecovery1800000000038 implements MigrationInterface {
  name = 'EmailCampaignRecovery1800000000038';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."email_campaigns"
        ADD COLUMN IF NOT EXISTS "sendingStartedAt" timestamptz NULL
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."email_campaigns"
        ADD COLUMN IF NOT EXISTS "subjectEn" varchar(140) NULL
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."email_campaigns"
        ADD COLUMN IF NOT EXISTS "bodyEn" text NULL
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."email_campaigns"
        DROP COLUMN IF EXISTS "bodyEn"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."email_campaigns"
        DROP COLUMN IF EXISTS "subjectEn"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."email_campaigns"
        DROP COLUMN IF EXISTS "sendingStartedAt"
    `);
  }
}
