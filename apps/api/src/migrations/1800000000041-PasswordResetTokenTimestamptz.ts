import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Zona horaria del token de reset (11.3).
 *
 * `createdAt` se creó como `timestamp` sin zona. El driver de Postgres lo
 * devuelve como hora local del proceso, y `resetPassword` resta `Date.now()`:
 * fuera de UTC la edad del token salía desplazada por el offset. En
 * Europe/Madrid el enlace se rechazaba como caducado nada más pedirlo; al
 * oeste de UTC habría durado una hora de más.
 *
 * Los valores existentes se interpretan como UTC (el `now()` de la base lo
 * es), de modo que el `USING ... AT TIME ZONE 'UTC'` conserva el instante.
 */
export class PasswordResetTokenTimestamptz1800000000041
  implements MigrationInterface
{
  name = 'PasswordResetTokenTimestamptz1800000000041';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."password_reset_tokens"
        ALTER COLUMN "createdAt" TYPE TIMESTAMPTZ
        USING "createdAt" AT TIME ZONE 'UTC'
    `);
  }

  /** Back to a naive column, keeping the UTC wall clock. */
  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`
      ALTER TABLE "bg_public"."password_reset_tokens"
        ALTER COLUMN "createdAt" TYPE TIMESTAMP
        USING "createdAt" AT TIME ZONE 'UTC'
    `);
  }
}
