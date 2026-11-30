import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A failure line names the request that failed, so the endpoint and model come
 * before the provider's reason. 240 characters were not enough for a 300
 * character URL plus a model: a gateway's HTML page consumed the whole budget
 * and the endpoint was cut off.
 *
 * Whether the failure was the provider rejecting the key is now stored with
 * it. Reading that from the text misclassified a gateway on `:4010` as a 401;
 * the column stays null on rows written before it existed, and only those
 * fall back to the text.
 */
export class AppProviderKeyFailureDiagnostics1800000000025
  implements MigrationInterface
{
  name = 'AppProviderKeyFailureDiagnostics1800000000025';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        ALTER COLUMN "lastError" TYPE varchar(512),
        ADD COLUMN IF NOT EXISTS "lastAuthFailure" boolean
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    // The shorter column cannot keep longer lines: trim them first so the
    // type change does not fail on a gateway page stored in full.
    await qr.query(`
      UPDATE "bg_public"."app_provider_keys"
         SET "lastError" = left("lastError", 240)
       WHERE length("lastError") > 240
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        DROP COLUMN IF EXISTS "lastAuthFailure",
        ALTER COLUMN "lastError" TYPE varchar(240)
    `);
  }
}
