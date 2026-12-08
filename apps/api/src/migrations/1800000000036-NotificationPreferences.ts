import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 5.1 — the notification toggles in the profile were a local-state mock: they
 * flipped on screen, then a `setTimeout` "saved" them and nothing was sent
 * anywhere, so every reload reset them. These four columns make the choices
 * real so the mailer (5.2) can honour them.
 *
 * Defaults mirror the values the mock card shipped with: account/budget
 * emails on, transaction alerts and marketing off. Existing rows inherit
 * those defaults, so a user who never touched the card keeps the behaviour
 * they saw.
 *
 * Push has no column on purpose: there is no delivery channel yet (no FCM,
 * no web-push service worker), so storing an opt-in would be another empty
 * promise. The card shows it as coming soon until that work lands.
 */
export class NotificationPreferences1800000000036
  implements MigrationInterface
{
  name = 'NotificationPreferences1800000000036';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "emailNotifications" boolean NOT NULL DEFAULT true
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "budgetAlerts" boolean NOT NULL DEFAULT true
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "transactionAlerts" boolean NOT NULL DEFAULT false
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        ADD COLUMN IF NOT EXISTS "marketingEmails" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "marketingEmails"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "transactionAlerts"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "budgetAlerts"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."user_settings"
        DROP COLUMN IF EXISTS "emailNotifications"
    `);
  }
}
