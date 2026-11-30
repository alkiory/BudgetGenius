import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The endpoint became required with a default of OpenAI's. On a deployment
 * that reached a private gateway through `OPENAI_BASE_URL` (which the SDK read
 * on its own before this change), that default would route the key and the
 * user's financial context to OpenAI instead. Rows that never chose an
 * endpoint now keep it unset and inherit the deployment value at runtime;
 * editing a row pins whatever the operator saves.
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
    await qr.query(`
      UPDATE "bg_public"."app_provider_keys"
        SET "baseUrl" = NULL
        WHERE "baseUrl" = 'https://api.openai.com/v1'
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
