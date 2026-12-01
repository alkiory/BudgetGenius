import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removes the size limit from the frozen row key and versions the receipt
 * fingerprint.
 *
 * `importSourceKey` holds the row's own fields, memo included, so a 128
 * character limit was a limit on the memo: a transfer with a long description
 * produced a longer key, PostgreSQL rejected the row and the whole upload
 * rolled back. The column becomes `text`, so the comparison keeps working for
 * a memo of any length.
 *
 * `fingerprintVersion` says what a receipt's `payloadHash` covers. Version 1
 * (the default here, applied to every receipt written before this change)
 * hashed the transaction rows alone; version 2 also covers the categories the
 * import writes. A retry is compared with its own receipt's version, so a
 * pre-existing import still replays while a reused key with a changed category
 * batch is refused instead of silently ignored.
 */
export class TransactionImportFingerprintVersion1800000000028
  implements MigrationInterface
{
  name = 'TransactionImportFingerprintVersion1800000000028';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ALTER COLUMN "importSourceKey" TYPE text
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transaction_import_receipts"
        ADD COLUMN IF NOT EXISTS "fingerprintVersion" integer NOT NULL DEFAULT 1
    `);
  }

  /**
   * Refuses to roll back once it would corrupt what it wrote.
   *
   * Dropping `fingerprintVersion` relabels category-aware hashes as rows-only,
   * so re-applying the migration and re-uploading an unchanged file answers
   * 409: the stored digest covers the categories and the comparison no longer
   * does. Shortening the key column has the same shape of damage — it has to
   * discard the tail of a long memo, and that tail is what a replay compares to
   * tell a deleted row from an edited one. Neither can be rebuilt from the
   * digest, so the rollback stops while the data is still consistent.
   */
  public async down(qr: QueryRunner): Promise<void> {
    const rows: Array<{ versioned: string; oversized: string }> = await qr.query(`
      SELECT
        (SELECT count(*) FROM "bg_public"."transaction_import_receipts"
          WHERE "fingerprintVersion" > 1) AS versioned,
        (SELECT count(*) FROM "bg_public"."transactions"
          WHERE length("importSourceKey") > 128) AS oversized
    `);
    const versioned = Number(rows[0]?.versioned ?? 0);
    const oversized = Number(rows[0]?.oversized ?? 0);

    if (versioned > 0 || oversized > 0) {
      throw new Error(
        `Refusing to roll back TransactionImportFingerprintVersion: ` +
          `${versioned} receipt(s) store a category-aware fingerprint and ` +
          `${oversized} row(s) store a row key longer than 128 characters. ` +
          `Rolling back would answer 409 to an unchanged repeat upload and ` +
          `lose the keys a replay compares. Delete those receipts and rows, ` +
          `or restore a backup, before reverting.`,
      );
    }

    await qr.query(`
      ALTER TABLE "bg_public"."transaction_import_receipts"
        DROP COLUMN IF EXISTS "fingerprintVersion"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ALTER COLUMN "importSourceKey" TYPE varchar(128)
    `);
  }
}
