import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Epic 11 / 11.5 — the bounce Resend reports has to land somewhere the
 * operator can see it, not only in a log line.
 *
 * These columns remember the last delivery problem for an address:
 * `emailBouncedAt` + `emailBounceType` for a bounce (Permanent / Transient,
 * as Resend names them) and `emailComplainedAt` for a spam complaint. A later
 * `email.delivered` clears the bounce pair, because a mailbox that accepts
 * mail again should stop looking broken.
 *
 * Nothing is initialized for existing rows: an account that never bounced has
 * no event to record, which is the honest value.
 */
export class UserEmailDeliverability1800000000045 implements MigrationInterface {
  name = 'UserEmailDeliverability1800000000045';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        ADD COLUMN IF NOT EXISTS "emailBouncedAt" timestamp with time zone
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        ADD COLUMN IF NOT EXISTS "emailBounceType" character varying(32)
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        ADD COLUMN IF NOT EXISTS "emailComplainedAt" timestamp with time zone
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        DROP COLUMN IF EXISTS "emailComplainedAt"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        DROP COLUMN IF EXISTS "emailBounceType"
    `);
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        DROP COLUMN IF EXISTS "emailBouncedAt"
    `);
  }
}
