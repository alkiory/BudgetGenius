import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The stored endpoint is optional: a row without one inherits the deployment
 * endpoint (`OPENAI_BASE_URL`, then OpenAI) instead of being pinned to OpenAI.
 *
 * A database that already ran an earlier version of migration 022 has every
 * row filled with OpenAI's URL, which is also a URL an operator can save on
 * purpose. The two cannot be told apart, so values are preserved here: an
 * operator opts a row into inheritance by clearing it in the backoffice.
 */
export class AppProviderKeyInheritedEndpoint1800000000024
  implements MigrationInterface
{
  name = 'AppProviderKeyInheritedEndpoint1800000000024';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        ALTER COLUMN "baseUrl" DROP NOT NULL,
        ALTER COLUMN "baseUrl" DROP DEFAULT
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      UPDATE "bg_public"."app_provider_keys"
        SET "baseUrl" = 'https://api.openai.com/v1'
        WHERE "baseUrl" IS NULL
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        ALTER COLUMN "baseUrl" SET DEFAULT 'https://api.openai.com/v1',
        ALTER COLUMN "baseUrl" SET NOT NULL
    `);
  }
}
