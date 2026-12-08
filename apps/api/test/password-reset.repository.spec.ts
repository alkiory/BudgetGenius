import { createHash } from 'crypto';
import {
  PasswordResetRepository,
  hashResetToken,
} from '@adapters/auth/persistence/password-reset.repository';

/**
 * El token del enlace no se guarda en claro. Estos tests fijan las dos mitades
 * del contrato: lo que se escribe en la tabla es el SHA-256, y la búsqueda
 * hashea el valor recibido antes de consultar.
 */
describe('PasswordResetRepository (hashed tokens)', () => {
  const rawToken =
    'f8c38d743d44ba34f008c4c53dfed488ce02bf976d69626ad93f17b425bd4881';

  let repo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    delete: jest.Mock;
  };
  let repository: PasswordResetRepository;

  beforeEach(() => {
    repo = {
      create: jest.fn((value: unknown) => value),
      save: jest.fn((value: Record<string, unknown>) =>
        Promise.resolve({ id: '7', ...value }),
      ),
      findOne: jest.fn(),
      delete: jest.fn(),
    };
    repository = new PasswordResetRepository(repo as never);
  });

  it('hashes deterministically with SHA-256 (known vector)', () => {
    // Vector de referencia de SHA-256 para "abc": si alguien cambia el
    // algoritmo, los enlaces ya enviados dejan de encontrarse.
    expect(hashResetToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hashResetToken(rawToken)).toBe(hashResetToken(rawToken));
  });

  it('stores the SHA-256 of the token, never the raw value', async () => {
    await repository.saveToken('user@example.com', rawToken);

    const saved = repo.create.mock.calls[0][0] as {
      email: string;
      token: string;
    };

    expect(saved.email).toBe('user@example.com');
    expect(saved.token).not.toBe(rawToken);
    expect(saved.token).toMatch(/^[a-f0-9]{64}$/);
    expect(saved.token).toBe(
      createHash('sha256').update(rawToken).digest('hex'),
    );
    // El hash no contiene el token, así que la fila no revela el enlace.
    expect(saved.token.includes(rawToken)).toBe(false);
  });

  it('looks the token up by its hash, not by the raw value', async () => {
    repo.findOne.mockResolvedValueOnce({ id: '7', email: 'user@example.com' });

    await expect(repository.findToken(rawToken)).resolves.toMatchObject({
      id: '7',
    });

    expect(repo.findOne).toHaveBeenCalledWith({
      where: { token: hashResetToken(rawToken) },
    });
    expect(repo.findOne.mock.calls[0][0].where.token).not.toBe(rawToken);
  });

  it('returns null when no row matches the hashed token', async () => {
    repo.findOne.mockResolvedValueOnce(null);

    await expect(repository.findToken('unknown-token')).resolves.toBeNull();
  });
});
