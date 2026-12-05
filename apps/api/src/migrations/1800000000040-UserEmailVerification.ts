import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Mailbox confirmation (11.2).
 *
 * Nullable and not backfilled: existing accounts, Google sign-ins and anyone
 * who never opens the welcome link keep NULL, which reads as "not confirmed".
 * The welcome link itself is a signed 24 h token, so no extra table is needed
 * — following it only stamps this column.
 */
export class UserEmailVerification1800000000040 implements MigrationInterface {
  name = 'UserEmailVerification1800000000040';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP NULL
    `);
  }

  /** Dropping the column only loses the confirmation time; accounts stay. */
  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users" DROP COLUMN IF EXISTS "emailVerifiedAt"
    `);
  }
}
