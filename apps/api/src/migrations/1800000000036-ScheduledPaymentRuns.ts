import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.5 — the automation log. Every occurrence the background sweep handles
 * leaves one row with its date, amount, card, outcome and, when it failed,
 * the reason. The unique index on (scheduledPaymentId, occurrenceDate) is the
 * idempotency guard: a second sweep for the same day inserts nothing.
 */
export class ScheduledPaymentRuns1800000000036
  implements MigrationInterface
{
  name = 'ScheduledPaymentRuns1800000000036';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."scheduled_payment_runs" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "scheduledPaymentId" integer NULL,
        "occurrenceDate" date NOT NULL,
        "amount" numeric(12,2) NOT NULL DEFAULT 0,
        "cardId" integer NULL,
        "status" varchar(16) NOT NULL,
        "reason" varchar(32) NULL,
        "transactionId" integer NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_scheduled_payment_runs_user" FOREIGN KEY ("userId")
          REFERENCES "bg_public"."users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_scheduled_payment_runs_payment" FOREIGN KEY ("scheduledPaymentId")
          REFERENCES "bg_public"."scheduled_payments"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_scheduled_payment_runs_card" FOREIGN KEY ("cardId")
          REFERENCES "bg_public"."cards"("id") ON DELETE SET NULL
      )
    `);
    await qr.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_scheduled_payment_runs_occurrence"
        ON "bg_public"."scheduled_payment_runs" ("scheduledPaymentId", "occurrenceDate")
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_scheduled_payment_runs_user"
        ON "bg_public"."scheduled_payment_runs" ("userId", "createdAt" DESC)
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."scheduled_payment_runs"`);
  }
}
