import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Finny no longer assumes OpenAI: each credential carries the base URL of the
 * provider it belongs to and the model identifier that provider expects.
 *
 * `baseUrl` is added without a default: a row that never chose one stays
 * unset and inherits the deployment endpoint (see migration 024), which is
 * what existing rows used to get from `OPENAI_BASE_URL` or OpenAI itself.
 */
export class AppProviderKeyEndpoints1800000000022
  implements MigrationInterface
{
  name = 'AppProviderKeyEndpoints1800000000022';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        ADD COLUMN IF NOT EXISTS "baseUrl" character varying(300),
        ADD COLUMN IF NOT EXISTS "model" character varying(120) NOT NULL DEFAULT 'gpt-4o-mini'
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."app_provider_keys"
        DROP COLUMN IF EXISTS "baseUrl",
        DROP COLUMN IF EXISTS "model"
    `);
  }
}
