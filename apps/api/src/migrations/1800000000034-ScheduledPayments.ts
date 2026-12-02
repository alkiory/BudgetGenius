import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Repeating payments entered by hand: card bills, services, subscriptions
 * and the payroll. Nothing is connected to a bank; `nextDueDate` is the
 * pending occurrence the owner marks as paid, and `cardId` is optional so a
 * payment that is not tied to a card still has a place on the board.
 */
export class ScheduledPayments1800000000034 implements MigrationInterface {
  name = 'ScheduledPayments1800000000034';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."scheduled_payments" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "name" varchar(80) NOT NULL,
        "direction" varchar(16) NOT NULL DEFAULT 'expense',
        "amount" numeric(12,2) NOT NULL DEFAULT 0,
        "frequency" varchar(16) NOT NULL DEFAULT 'monthly',
        "nextDueDate" date NOT NULL,
        "cardId" integer NULL,
        "active" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_scheduled_payments_user" FOREIGN KEY ("userId")
          REFERENCES "bg_public"."users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_scheduled_payments_card" FOREIGN KEY ("cardId")
          REFERENCES "bg_public"."cards"("id") ON DELETE SET NULL
      )
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_scheduled_payments_user"
        ON "bg_public"."scheduled_payments" ("userId", "nextDueDate")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."scheduled_payments"`);
  }
}
