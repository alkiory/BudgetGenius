import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Families: the group, its members and its one-use invitation codes.
 *
 * The two unique indexes carry the rules the service also checks, so a race
 * cannot slip past them: `UQ_group_members_user` keeps an account in a single
 * family (the shape this stage promises), and `UQ_group_members_group_user`
 * stops the same person being added twice.
 *
 * Nothing is backfilled: no account belongs to a family until someone creates
 * one, so existing finance rows keep their current, per-user meaning.
 */
export class FamilyGroups1800000000029 implements MigrationInterface {
  name = 'FamilyGroups1800000000029';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."groups" (
        "id" SERIAL PRIMARY KEY,
        "name" varchar(60) NOT NULL,
        "ownerId" integer NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_groups_owner" FOREIGN KEY ("ownerId")
          REFERENCES "bg_public"."users"("id") ON DELETE CASCADE
      )
    `);

    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."group_members" (
        "id" SERIAL PRIMARY KEY,
        "groupId" integer NOT NULL,
        "userId" integer NOT NULL,
        "role" varchar(10) NOT NULL DEFAULT 'member',
        "joinedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_group_members_group" FOREIGN KEY ("groupId")
          REFERENCES "bg_public"."groups"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_group_members_user" FOREIGN KEY ("userId")
          REFERENCES "bg_public"."users"("id") ON DELETE CASCADE
      )
    `);
    await qr.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_group_members_group_user"
        ON "bg_public"."group_members" ("groupId", "userId")
    `);
    await qr.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_group_members_user"
        ON "bg_public"."group_members" ("userId")
    `);

    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."group_invites" (
        "id" SERIAL PRIMARY KEY,
        "groupId" integer NOT NULL,
        "code" varchar(12) NOT NULL,
        "createdByUserId" integer NOT NULL,
        "expiresAt" timestamp NOT NULL,
        "acceptedAt" timestamp NULL,
        "acceptedByUserId" integer NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_group_invites_group" FOREIGN KEY ("groupId")
          REFERENCES "bg_public"."groups"("id") ON DELETE CASCADE
      )
    `);
    await qr.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_group_invites_code"
        ON "bg_public"."group_invites" ("code")
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_group_invites_group"
        ON "bg_public"."group_invites" ("groupId")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."group_invites"`);
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."group_members"`);
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."groups"`);
  }
}
