import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Links imported rows to the receipt that created them.
 *
 * A receipt is what makes a retried upload safe, but it outlives the rows: the
 * user can delete imported transactions from the table, and the next upload of
 * the same file then reported a replay with nothing behind it. The link lets a
 * replayed upload compare the receipt's rows with the payload and insert only
 * the missing ones, so ordinary retries still insert nothing and a full or
 * partial deletion comes back without duplicating the rows that survived.
 *
 * `ON DELETE SET NULL` keeps ledger rows when a receipt disappears; rows
 * written before this migration stay `NULL` and are simply never reconciled.
 */
export class TransactionImportReceiptLink1800000000026
  implements MigrationInterface
{
  name = 'TransactionImportReceiptLink1800000000026';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ADD COLUMN IF NOT EXISTS "importReceiptId" integer
          REFERENCES "bg_public"."transaction_import_receipts" ("id")
          ON DELETE SET NULL
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_transactions_importReceiptId"
        ON "bg_public"."transactions" ("importReceiptId")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(
      `DROP INDEX IF EXISTS "bg_public"."IDX_transactions_importReceiptId"`,
    );
    await qr.query(
      `ALTER TABLE "bg_public"."transactions" DROP COLUMN IF EXISTS "importReceiptId"`,
    );
  }
}
