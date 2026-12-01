import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes a replayed import tell "still there" from "edited" and from
 * "unknown".
 *
 * `importSourceKey` freezes the spreadsheet row that created a transaction.
 * Edits rewrite `description`, `category` or `amount` in place, so matching a
 * replay against the row's current values made an edited row look missing and
 * the original row was inserted next to it. The key is written once, at
 * insertion, and never updated.
 *
 * `tracksRows` marks the receipts whose rows can be reconciled. Receipts
 * written before this migration (and before `1800000000026`, which added the
 * link) have no per-row record, so a replay must not guess: they keep the
 * zero-insert replay instead of trusting an empty set as "everything was
 * deleted". Only new receipts are marked, so an eligible receipt with no rows
 * left after a full deletion is still recognised as eligible.
 */
export class TransactionImportSourceRow1800000000027
  implements MigrationInterface
{
  name = 'TransactionImportSourceRow1800000000027';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ADD COLUMN IF NOT EXISTS "importSourceKey" varchar(128)
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transaction_import_receipts"
        ADD COLUMN IF NOT EXISTS "tracksRows" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transaction_import_receipts"
        DROP COLUMN IF EXISTS "tracksRows"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP COLUMN IF EXISTS "importSourceKey"
    `);
  }
}
