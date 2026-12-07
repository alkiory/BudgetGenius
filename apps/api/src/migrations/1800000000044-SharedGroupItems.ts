import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds explicit `isShared` flags to `budgets` and `transactions` so a group
 * member can choose per-budget (and per-transaction from the group dashboard)
 * what appears in the dedicated Group Dashboard without mixing into their
 * personal dashboard.
 */
export class SharedGroupItems1800000000044 implements MigrationInterface {
  name = 'SharedGroupItems1800000000044';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."budgets"
        ADD COLUMN IF NOT EXISTS "isShared" boolean NOT NULL DEFAULT false
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        ADD COLUMN IF NOT EXISTS "isShared" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."transactions"
        DROP COLUMN IF EXISTS "isShared"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."budgets"
        DROP COLUMN IF EXISTS "isShared"
    `);
  }
}
