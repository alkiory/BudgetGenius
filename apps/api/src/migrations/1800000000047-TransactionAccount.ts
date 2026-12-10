import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RF-03 — a savings contribution now leaves an account, so the ledger row
 * records which one. `cardId` is frozen at write time, like `budgetCategoryId`:
 * deleting the card later keeps the history and only clears the link
 * (`ON DELETE SET NULL`), so a deposit never disappears with its account.
 */
export class TransactionAccount1800000000047 implements MigrationInterface {
  name = 'TransactionAccount1800000000047';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ADD COLUMN IF NOT EXISTS "cardId" integer NULL
    `);
    await qr.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conname = 'FK_transactions_card'
             AND conrelid = '"bg_public"."transactions"'::regclass
        ) THEN
          ALTER TABLE "bg_public"."transactions"
            ADD CONSTRAINT "FK_transactions_card" FOREIGN KEY ("cardId")
            REFERENCES "bg_public"."cards"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_transactions_cardId"
        ON "bg_public"."transactions" ("cardId")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      DROP INDEX IF EXISTS "bg_public"."IDX_transactions_cardId"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP CONSTRAINT IF EXISTS "FK_transactions_card"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP COLUMN IF EXISTS "cardId"
    `);
  }
}
