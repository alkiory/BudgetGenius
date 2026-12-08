import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Profile photos.
 *
 * The column stores the path of a file already validated and written by
 * `MediaService` (`/api/media/<random-name>`), never a URL the client picks:
 * an account can only change this through `POST /user/avatar`.
 *
 * Nullable and not backfilled: an account without a photo keeps rendering its
 * initials, which is what every existing row does today.
 */
export class UserAvatar1800000000031 implements MigrationInterface {
  name = 'UserAvatar1800000000031';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users"
        ADD COLUMN IF NOT EXISTS "imageUrl" varchar(300) NULL
    `);
  }

  /**
   * Dropping the column leaves the uploaded files orphaned in `uploads/`.
   * They are random-named and read-only, so this is a storage leak, not a
   * data-integrity problem; keeping the files is safer than deleting files
   * that a restored backup could still reference.
   */
  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."users" DROP COLUMN IF EXISTS "imageUrl"
    `);
  }
}
