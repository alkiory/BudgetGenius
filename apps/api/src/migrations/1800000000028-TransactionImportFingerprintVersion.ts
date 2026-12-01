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

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transaction_import_receipts"
        DROP COLUMN IF EXISTS "fingerprintVersion"
    `);
    // Shortening the column cannot keep longer keys; trim them so the type
    // change does not fail on a long memo.
    await qr.query(`
      UPDATE "bg_public"."transactions"
         SET "importSourceKey" = left("importSourceKey", 128)
       WHERE length("importSourceKey") > 128
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ALTER COLUMN "importSourceKey" TYPE varchar(128)
    `);
  }
}
