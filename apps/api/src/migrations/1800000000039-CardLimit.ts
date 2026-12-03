import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product limit: a user keeps at most four cards in total.
 *
 * The service checks the count before inserting, but two concurrent requests
 * can both read three cards. The trigger takes a transaction-scoped advisory
 * lock per user before counting, so the second insert waits for the first to
 * commit and then sees the fourth row. Existing users above the limit keep
 * their rows: the trigger only guards new inserts.
 */
export class CardLimit1800000000039 implements MigrationInterface {
  name = 'CardLimit1800000000039';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE OR REPLACE FUNCTION "bg_public"."enforce_card_limit"()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        PERFORM pg_advisory_xact_lock(hashtext('cards:user'), NEW."userId");

        IF (
          SELECT COUNT(*)
          FROM "bg_public"."cards"
          WHERE "userId" = NEW."userId"
        ) >= 4 THEN
          RAISE EXCEPTION 'CARD_LIMIT_REACHED' USING ERRCODE = 'P0001';
        END IF;

        RETURN NEW;
      END;
      $$
    `);

    await qr.query(`
      DROP TRIGGER IF EXISTS "TRG_cards_limit"
        ON "bg_public"."cards"
    `);

    await qr.query(`
      CREATE TRIGGER "TRG_cards_limit"
      BEFORE INSERT ON "bg_public"."cards"
      FOR EACH ROW
      EXECUTE FUNCTION "bg_public"."enforce_card_limit"()
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      DROP TRIGGER IF EXISTS "TRG_cards_limit"
        ON "bg_public"."cards"
    `);
    await qr.query(`
      DROP FUNCTION IF EXISTS "bg_public"."enforce_card_limit"()
    `);
  }
}
