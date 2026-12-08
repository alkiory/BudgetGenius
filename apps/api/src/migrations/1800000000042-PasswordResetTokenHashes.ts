import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tokens de reset como hash (11.3).
 *
 * `password_reset_tokens.token` guardaba el valor en claro del enlace. Ahora el
 * repositorio escribe y busca SHA-256, así que las filas anteriores dejarían de
 * encontrarse igualmente — y seguirían siendo credenciales utilizables por
 * quien leyera la tabla. Se borran en vez de convertirlas: hashearlas en SQL
 * exigiría la extensión `pgcrypto`, y un enlace de reset caduca en una hora, de
 * modo que el coste máximo es pedir uno nuevo.
 */
export class PasswordResetTokenHashes1800000000042
  implements MigrationInterface
{
  name = 'PasswordResetTokenHashes1800000000042';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`DELETE FROM "bg_public"."password_reset_tokens"`);
  }

  /**
   * Sin vuelta atrás: los valores en claro no se pueden reconstruir desde un
   * hash, y los enlaces que existían ya se invalidaron en `up`.
   */
  public async down(): Promise<void> {
    // Intencionadamente vacío.
  }
}
