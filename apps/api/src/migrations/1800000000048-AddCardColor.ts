import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets a card keep its own display color instead of the debit/credit default.
 * Existing rows are left untouched: they keep the default until the owner
 * picks a color in the card form.
 */
export class AddCardColor1800000000048 implements MigrationInterface {
  name = 'AddCardColor1800000000048';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."cards"
        ADD COLUMN IF NOT EXISTS "color" varchar(16) NULL
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."cards"
        DROP COLUMN IF EXISTS "color"
    `);
  }
}
