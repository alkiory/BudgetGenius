import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * What each member shows the family. Both columns start off, so every existing
 * member stays as private as they were before the feature existed: nobody's
 * numbers become visible because of an upgrade.
 */
export class GroupMemberSharing1800000000030 implements MigrationInterface {
  name = 'GroupMemberSharing1800000000030';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bg_public"."group_members" ADD "sharesTransactions" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "bg_public"."group_members" ADD "sharesBudgets" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Same rule as 0029: rolling back never destroys choices a person made.
    const exists = await queryRunner.query(
      `SELECT to_regclass('bg_public.group_members') AS "table"`,
    );
    if (!exists[0]?.table) return;

    const rows = await queryRunner.query(
      `SELECT count(*)::int AS shared
         FROM "bg_public"."group_members"
        WHERE "sharesTransactions" = true OR "sharesBudgets" = true`,
    );
    const shared = Number(rows[0]?.shared ?? 0);
    if (shared > 0) {
      throw new Error(
        `Refusing to roll back GroupMemberSharing: ${shared} member(s) already chose what to share, and dropping these columns would lose that choice.`,
      );
    }

    await queryRunner.query(`ALTER TABLE "bg_public"."group_members" DROP COLUMN "sharesBudgets"`);
    await queryRunner.query(
      `ALTER TABLE "bg_public"."group_members" DROP COLUMN "sharesTransactions"`,
    );
  }
}
