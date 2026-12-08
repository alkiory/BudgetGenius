import { FamilyGroups1800000000029 } from '@migrations/1800000000029-FamilyGroups';
import { QueryRunner } from 'typeorm';

function fakeRunner(results: unknown[][]) {
  const query = jest.fn();
  for (const result of results) {
    query.mockResolvedValueOnce(result);
  }
  return { query } as unknown as QueryRunner & { query: jest.Mock };
}

const migration = new FamilyGroups1800000000029();

describe('FamilyGroups migration down', () => {
  it('refuses to drop tables that still hold families', async () => {
    const qr = fakeRunner([
      [{ name: 'bg_public.groups' }],
      [{ groups: '2', members: '3', invites: '1' }],
    ]);

    await expect(migration.down(qr)).rejects.toThrow(
      /Refusing to roll back FamilyGroups/,
    );
    expect(qr.query).toHaveBeenCalledTimes(2);
  });

  it('drops the three tables when they are empty', async () => {
    const qr = fakeRunner([
      [{ name: 'bg_public.groups' }],
      [{ groups: '0', members: '0', invites: '0' }],
      [], [], [],
    ]);

    await expect(migration.down(qr)).resolves.toBeUndefined();
    expect(qr.query).toHaveBeenCalledTimes(5);
  });

  it('does nothing when the migration never ran', async () => {
    const qr = fakeRunner([[{ name: null }]]);

    await expect(migration.down(qr)).resolves.toBeUndefined();
    expect(qr.query).toHaveBeenCalledTimes(1);
  });
});
