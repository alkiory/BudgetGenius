import { getMetadataArgsStorage } from 'typeorm';
import { PasswordResetToken } from '@domain/auth/password-reset.entity';

/**
 * El TTL de 1 h se calcula en JS (`Date.now() - createdAt`), así que la columna
 * tiene que llevar zona horaria. Con `timestamp` a secas, el driver devuelve la
 * hora local del proceso y el enlace se rechaza al instante en Europe/Madrid
 * (y dura una hora de más al oeste de UTC). Ver la migración
 * `1800000000041-PasswordResetTokenTimestamptz`.
 */
describe('PasswordResetToken', () => {
  it('declares createdAt as timestamptz so the TTL is timezone-safe', () => {
    const column = getMetadataArgsStorage().columns.find(
      (candidate) =>
        candidate.target === PasswordResetToken &&
        candidate.propertyName === 'createdAt',
    );

    expect(column).toBeDefined();
    expect((column?.options as { type?: string }).type).toBe('timestamptz');
  });
});
