import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Epic 11 / 11.8 — «última campaña afectada».
 *
 * Until now a bounce or a complaint told the operator which address broke but
 * not which campaign caused it: the delivery was logged with Resend's message
 * id and then forgotten. This table keeps one row per campaign email that
 * actually left the API, so the webhook can turn the `email_id` it receives
 * back into a campaign.
 *
 * `users.emailIssueCampaignId` is the answer the backoffice reads. It is
 * overwritten on every bounce or complaint (and set to NULL when the event
 * cannot be traced to a campaign), so an old campaign never sticks to a newer
 * problem.
 *
 * Rows are history: a sent campaign cannot be deleted (see
 * `EmailCampaignService.remove`), and CASCADE only matters for a draft, which
 * has no deliveries.
 */
export class EmailCampaignDeliveries1800000000046 implements MigrationInterface {
  name = 'EmailCampaignDeliveries1800000000046';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."email_campaign_deliveries" (
        "id" SERIAL PRIMARY KEY,
        "campaignId" integer NOT NULL
          REFERENCES "bg_public"."email_campaigns"("id") ON DELETE CASCADE,
        "userId" integer NULL
          REFERENCES "bg_public"."users"("id") ON DELETE SET NULL,
        "email" varchar(320) NOT NULL,
        "providerMessageId" varchar(128) NULL,
        "sentAt" timestamp with time zone NOT NULL DEFAULT now()
      )
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_email_campaign_deliveries_message"
        ON "bg_public"."email_campaign_deliveries" ("providerMessageId")
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_email_campaign_deliveries_email"
        ON "bg_public"."email_campaign_deliveries" (lower("email"))
    `);

    await qr.query(`
      ALTER TABLE "bg_public"."users"
        ADD COLUMN IF NOT EXISTS "emailIssueCampaignId" integer NULL
          REFERENCES "bg_public"."email_campaigns"("id") ON DELETE SET NULL
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        DROP COLUMN IF EXISTS "emailIssueCampaignId"
    `);
    await qr.query(
      `DROP INDEX IF EXISTS "bg_public"."IDX_email_campaign_deliveries_email"`,
    );
    await qr.query(
      `DROP INDEX IF EXISTS "bg_public"."IDX_email_campaign_deliveries_message"`,
    );
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."email_campaign_deliveries"`);
  }
}
