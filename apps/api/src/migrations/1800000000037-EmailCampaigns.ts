import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 5.2 — campaign emails authored in the backoffice.
 *
 * Announcements (app_notifications) are in-app and need no delivery state.
 * Email campaigns do: they can be scheduled, they are claimed once by the
 * dispatcher, and the backoffice shows how many recipients were reached.
 * `scheduledAt` is timestamptz for the same reason announcements use it — the
 * due comparison runs against the database's `now()`.
 */
export class EmailCampaigns1800000000037 implements MigrationInterface {
  name = 'EmailCampaigns1800000000037';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."email_campaigns" (
        "id" SERIAL PRIMARY KEY,
        "subject" varchar(140) NOT NULL,
        "body" text NOT NULL,
        "status" varchar(16) NOT NULL DEFAULT 'draft',
        "scheduledAt" timestamptz NULL,
        "sentAt" timestamptz NULL,
        "recipients" integer NOT NULL DEFAULT 0,
        "failures" integer NOT NULL DEFAULT 0,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now()
      )
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_email_campaigns_due"
        ON "bg_public"."email_campaigns" ("status", "scheduledAt")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(
      `DROP INDEX IF EXISTS "bg_public"."IDX_email_campaigns_due"`,
    );
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."email_campaigns"`);
  }
}
