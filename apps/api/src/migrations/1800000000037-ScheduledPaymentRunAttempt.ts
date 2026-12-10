import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.5 — the retry guard needs the day of the last attempt, not the day the row
 * was created. `createdAt` goes back to meaning "when this row appeared";
 * `lastAttemptAt` moves every time the sweep looks at that occurrence again.
 *
 * Existing rows are backfilled with their `createdAt`, so a failure recorded
 * before this migration keeps the same retry behaviour.
 */
export class ScheduledPaymentRunAttempt1800000000037
  implements MigrationInterface
{
  name = 'ScheduledPaymentRunAttempt1800000000037';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."scheduled_payment_runs"
        ADD COLUMN IF NOT EXISTS "lastAttemptAt" timestamp NULL
    `);
    await qr.query(`
      UPDATE "bg_public"."scheduled_payment_runs"
         SET "lastAttemptAt" = "createdAt"
       WHERE "lastAttemptAt" IS NULL
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."scheduled_payment_runs"
        ALTER COLUMN "lastAttemptAt" SET NOT NULL,
        ALTER COLUMN "lastAttemptAt" SET DEFAULT now()
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."scheduled_payment_runs"
        DROP COLUMN IF EXISTS "lastAttemptAt"
    `);
  }
}
