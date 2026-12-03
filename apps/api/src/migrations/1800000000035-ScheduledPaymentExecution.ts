import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.4 — paying a scheduled occurrence now also writes its ledger row, so the
 * payment shows up in transactions, reports, budgets and the dashboard
 * balance instead of only moving the card figure.
 *
 * `category` is stored on the schedule because the generated row needs the
 * same category the transaction form would use; `scheduledPaymentId` on the
 * ledger row traces it back (kept as SET NULL so deleting a schedule never
 * erases paid history). The partial unique index makes one occurrence per
 * schedule a database invariant, not just a service check.
 */
export class ScheduledPaymentExecution1800000000035
  implements MigrationInterface
{
  name = 'ScheduledPaymentExecution1800000000035';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."scheduled_payments"
        ADD COLUMN IF NOT EXISTS "category" varchar(80) NOT NULL DEFAULT 'Other'
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ADD COLUMN IF NOT EXISTS "scheduledPaymentId" integer NULL
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP CONSTRAINT IF EXISTS "FK_transactions_scheduled_payment"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ADD CONSTRAINT "FK_transactions_scheduled_payment"
        FOREIGN KEY ("scheduledPaymentId")
        REFERENCES "bg_public"."scheduled_payments"("id") ON DELETE SET NULL
    `);
    await qr.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_transactions_scheduled_occurrence"
        ON "bg_public"."transactions" ("scheduledPaymentId", "date")
        WHERE "scheduledPaymentId" IS NOT NULL
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(
      `DROP INDEX IF EXISTS "bg_public"."UQ_transactions_scheduled_occurrence"`,
    );
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP CONSTRAINT IF EXISTS "FK_transactions_scheduled_payment"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP COLUMN IF EXISTS "scheduledPaymentId"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."scheduled_payments"
        DROP COLUMN IF EXISTS "category"
    `);
  }
}
