import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RF-04 — an edit to a contribution moves money, so the previous and the new
 * values are kept as history. The ledger row holds only its latest state; this
 * table is the trail that says what changed, when and by whom.
 *
 * `ON DELETE CASCADE` ties the history to the row it describes: deleting the
 * movement removes its edits, because there is nothing left to explain.
 */
export class TransactionEdits1800000000048 implements MigrationInterface {
  name = 'TransactionEdits1800000000048';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."transaction_edits" (
        "id" serial PRIMARY KEY,
        "transactionId" integer NOT NULL,
        "userId" integer NOT NULL,
        "before" jsonb NOT NULL,
        "after" jsonb NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now()
      )
    `);
    await qr.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conname = 'FK_transaction_edits_transaction'
             AND conrelid = '"bg_public"."transaction_edits"'::regclass
        ) THEN
          ALTER TABLE "bg_public"."transaction_edits"
            ADD CONSTRAINT "FK_transaction_edits_transaction"
            FOREIGN KEY ("transactionId")
            REFERENCES "bg_public"."transactions"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
           WHERE conname = 'FK_transaction_edits_user'
             AND conrelid = '"bg_public"."transaction_edits"'::regclass
        ) THEN
          ALTER TABLE "bg_public"."transaction_edits"
            ADD CONSTRAINT "FK_transaction_edits_user"
            FOREIGN KEY ("userId")
            REFERENCES "bg_public"."users"("id") ON DELETE CASCADE;
        END IF;
      END $$;
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_transaction_edits_transactionId"
        ON "bg_public"."transaction_edits" ("transactionId")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      DROP INDEX IF EXISTS "bg_public"."IDX_transaction_edits_transactionId"
    `);
    await qr.query(`
      DROP TABLE IF EXISTS "bg_public"."transaction_edits"
    `);
  }
}
