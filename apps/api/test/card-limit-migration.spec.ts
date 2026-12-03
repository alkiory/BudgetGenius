import { CardLimit1800000000039 } from '@migrations/1800000000039-CardLimit';
import { QueryRunner } from 'typeorm';

function fakeRunner(results: unknown[][]) {
  const query = jest.fn();
  for (const result of results) {
    query.mockResolvedValueOnce(result);
  }
  return { query } as unknown as QueryRunner & { query: jest.Mock };
}

const migration = new CardLimit1800000000039();

describe('CardLimit migration', () => {
  it('serializes inserts per user and rejects the fifth card', async () => {
    const qr = fakeRunner([[], [], []]);

    await migration.up(qr);

    const statements = qr.query.mock.calls.map((call) => String(call[0]));
    expect(statements).toHaveLength(3);
    expect(statements[0]).toContain('pg_advisory_xact_lock');
    expect(statements[0]).toContain('COUNT(*)');
    expect(statements[0]).toContain('>= 4');
    expect(statements[0]).toContain("RAISE EXCEPTION 'CARD_LIMIT_REACHED'");
    expect(statements[1]).toContain('DROP TRIGGER IF EXISTS "TRG_cards_limit"');
    expect(statements[2]).toContain('CREATE TRIGGER "TRG_cards_limit"');
    expect(statements[2]).toContain('BEFORE INSERT');
  });

  it('removes the trigger and its function on rollback', async () => {
    const qr = fakeRunner([[], []]);

    await migration.down(qr);

    const statements = qr.query.mock.calls.map((call) => String(call[0]));
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain('DROP TRIGGER IF EXISTS "TRG_cards_limit"');
    expect(statements[1]).toContain(
      'DROP FUNCTION IF EXISTS "bg_public"."enforce_card_limit"()',
    );
  });
});
