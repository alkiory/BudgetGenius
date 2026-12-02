import { GroupMemberSharing1800000000030 } from '@migrations/1800000000030-GroupMemberSharing';
import { QueryRunner } from 'typeorm';

function fakeRunner(results: unknown[][]) {
  const query = jest.fn();
  for (const result of results) {
    query.mockResolvedValueOnce(result);
  }
  return { query } as unknown as QueryRunner & { query: jest.Mock };
}

const migration = new GroupMemberSharing1800000000030();

describe('GroupMemberSharing migration', () => {
  it('adds both columns as private by default', async () => {
    const qr = fakeRunner([[], []]);

    await migration.up(qr);

    const statements = qr.query.mock.calls.map((call) => String(call[0]));
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain('"sharesTransactions" boolean NOT NULL DEFAULT false');
    expect(statements[1]).toContain('"sharesBudgets" boolean NOT NULL DEFAULT false');
  });

  it('keeps the columns when a member already chose what to share', async () => {
    const qr = fakeRunner([[{ table: 'bg_public.group_members' }], [{ shared: '2' }]]);

    await expect(migration.down(qr)).rejects.toThrow(
      /Refusing to roll back GroupMemberSharing/,
    );
    expect(qr.query.mock.calls.map((call) => String(call[0]))).toHaveLength(2);
  });

  it('drops the columns when nobody shares anything', async () => {
    const qr = fakeRunner([[{ table: 'bg_public.group_members' }], [{ shared: '0' }], [], []]);

    await expect(migration.down(qr)).resolves.toBeUndefined();
    expect(qr.query).toHaveBeenCalledTimes(4);
  });

  it('does nothing when the table is not there', async () => {
    const qr = fakeRunner([[{ table: null }]]);

    await expect(migration.down(qr)).resolves.toBeUndefined();
    expect(qr.query).toHaveBeenCalledTimes(1);
  });
});
