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

    // Before this column existed, a member's account-wide switch was what put
    // their rows in everyone else's dashboard. Carry that intent over instead
    // of starting the new family panel empty.
    await qr.query(`
      UPDATE "bg_public"."transactions" AS t
        SET "isShared" = true
        FROM "bg_public"."group_members" AS gm
        WHERE gm."userId" = t."userId"
          AND gm."sharesTransactions" = true
          AND t."isShared" = false
    `);
    await qr.query(`
      UPDATE "bg_public"."budgets" AS b
        SET "isShared" = true
        FROM "bg_public"."group_members" AS gm
        WHERE gm."userId" = b."userId"
          AND gm."sharesBudgets" = true
          AND b."isShared" = false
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
