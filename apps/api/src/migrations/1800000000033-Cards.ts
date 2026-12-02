import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cards entered by hand.
 *
 * Nothing is connected to a bank: `balance` and `creditLimit` are figures the
 * owner types in. `last4` keeps only the four digits the UI shows, never the
 * full number, and deleting the account removes its cards with it.
 */
export class Cards1800000000033 implements MigrationInterface {
  name = 'Cards1800000000033';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE IF NOT EXISTS "bg_public"."cards" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "name" varchar(80) NOT NULL,
        "type" varchar(16) NOT NULL DEFAULT 'debit',
        "last4" varchar(4) NULL,
        "balance" numeric(12,2) NOT NULL DEFAULT 0,
        "creditLimit" numeric(12,2) NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_cards_user" FOREIGN KEY ("userId")
          REFERENCES "bg_public"."users"("id") ON DELETE CASCADE
      )
    `);
    await qr.query(`
      CREATE INDEX IF NOT EXISTS "IDX_cards_user"
        ON "bg_public"."cards" ("userId")
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`DROP TABLE IF EXISTS "bg_public"."cards"`);
  }
}
