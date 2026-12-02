import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Family photos.
 *
 * Like the account avatar, the column stores the path of a file already
 * validated and written by `MediaService` (`/api/media/<random-name>`), never
 * a URL the client picks; only `POST /groups/image` writes it, and only for
 * the family owner.
 *
 * Nullable and not backfilled: a family without a photo keeps rendering the
 * initials of its name, which is what every existing row does today.
 */
export class GroupImage1800000000032 implements MigrationInterface {
  name = 'GroupImage1800000000032';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."groups"
        ADD COLUMN IF NOT EXISTS "imageUrl" varchar(300) NULL
    `);
  }

  /** The uploaded files stay in `uploads/`, read-only and random-named. */
  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."groups" DROP COLUMN IF EXISTS "imageUrl"
    `);
  }
}
