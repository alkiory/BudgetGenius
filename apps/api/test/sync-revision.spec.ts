import { SyncService } from '@application/sync/sync.service';

/**
 * The revision has to change when a relative publishes a transaction: the
 * caller does not own that row, but it is part of the dashboard and reports
 * they are looking at. Before this regression test the SQL only filtered by
 * the caller's `userId`, so the other member's write was invisible until a
 * full page reload.
 */
describe('SyncService family scope', () => {
  function makeService() {
    const query = jest.fn().mockResolvedValue([
      {
        transactionsCount: '1',
        transactionsUpdated: '2026-12-06 10:00:00',
        budgetsCount: '0',
        budgetsUpdated: '',
        budgetCategoriesCount: '0',
        budgetCategoriesUpdated: '',
        categoriesCount: '0',
        categoriesUpdated: '',
        settingsUpdated: '',
        notificationsCount: '0',
        notificationsUpdated: '',
      },
    ]);
    const redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    };
    const family = {
      visibleUserIds: jest.fn(async (id: number, resource: string) =>
        resource === 'transactions' ? [id, 8] : [id],
      ),
    };
    const service = new SyncService(
      { options: { schema: 'bg_public' }, query } as never,
      redis as never,
      family as never,
    );
    return { service, query, family };
  }

  it('reads the ledger and budgets through the caller family scope', async () => {
    const { service, query, family } = makeService();

    await service.getRevision(7);

    expect(family.visibleUserIds).toHaveBeenCalledWith(7, 'transactions');
    expect(family.visibleUserIds).toHaveBeenCalledWith(7, 'budgets');
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, parameters] = query.mock.calls[0];
    expect(sql).toContain('"userId" = ANY($1::int[])');
    expect(sql).toContain('"userId" = ANY($2::int[])');
    expect(parameters).toEqual([[7, 8], [7], 7]);
  });

  it('changes when a relative adds a shared transaction', async () => {
    const { service, query } = makeService();

    const first = await service.getRevision(7);
    query.mockResolvedValueOnce([
      {
        transactionsCount: '2',
        transactionsUpdated: '2026-12-06 10:05:00',
        budgetsCount: '0',
        budgetsUpdated: '',
        budgetCategoriesCount: '0',
        budgetCategoriesUpdated: '',
        categoriesCount: '0',
        categoriesUpdated: '',
        settingsUpdated: '',
        notificationsCount: '0',
        notificationsUpdated: '',
      },
    ]);
    const second = await service.getRevision(7);

    expect(second.revision).not.toBe(first.revision);
  });
});
