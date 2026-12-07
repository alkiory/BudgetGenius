import { FamilyScopeService } from '@application/group/family-scope.service';

function makeScope() {
  const members = { findOne: jest.fn(), find: jest.fn() };
  const settings = { getCurrencyForUser: jest.fn() };
  const currency = { rate: jest.fn() };
  const service = new FamilyScopeService(
    members as never,
    settings as never,
    currency as never,
  );
  return { service, members, settings, currency };
}

describe('FamilyScopeService', () => {
  it('reads only the caller when they have no family', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue(null);

    await expect(service.visibleUserIds(7, 'transactions')).resolves.toEqual([
      7,
    ]);
    expect(members.find).not.toHaveBeenCalled();
  });

  it('adds the relatives who published transactions', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({ groupId: 42 });
    members.find.mockResolvedValue([{ userId: 7 }, { userId: 8 }]);

    await expect(service.visibleUserIds(7, 'transactions')).resolves.toEqual([
      7, 8,
    ]);
    expect(members.find).toHaveBeenCalledWith({
      where: { groupId: 42, sharesTransactions: true },
      select: { userId: true },
    });
  });

  it('keeps budgets and transactions apart', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({ groupId: 42 });
    members.find.mockResolvedValue([{ userId: 9 }]);

    await service.visibleUserIds(7, 'budgets');

    expect(members.find).toHaveBeenCalledWith({
      where: { groupId: 42, sharesBudgets: true },
      select: { userId: true },
    });
  });

  it('never returns a member whose flag is off', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({ groupId: 42 });
    // The database only answers with the flagged rows; 9 stayed private.
    members.find.mockResolvedValue([{ userId: 8 }]);

    const visible = await service.visibleUserIds(7, 'transactions');

    expect(visible).toEqual([7, 8]);
    expect(visible).not.toContain(9);
  });

  it('does not duplicate the caller when their own flag is on', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({ groupId: 42 });
    members.find.mockResolvedValue([{ userId: 7 }, { userId: 8 }]);

    await expect(service.visibleUserIds(7, 'transactions')).resolves.toEqual([
      7, 8,
    ]);
  });

  it('returns the family channel only when the member publishes that resource', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({
      groupId: 42,
      sharesTransactions: true,
      sharesBudgets: false,
    });

    await expect(
      service.groupIdForSharing(7, 'transactions'),
    ).resolves.toBe(42);
    await expect(
      service.groupIdForSharing(7, 'budgets'),
    ).resolves.toBeNull();
  });

  it('has no family channel for an account without a family', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue(null);

    await expect(
      service.groupIdForSharing(7, 'transactions'),
    ).resolves.toBeNull();
  });

  it('does not ask for rates when the scope is only the caller', async () => {
    const { service, settings, currency } = makeScope();

    await expect(service.ratesFor(7, [7])).resolves.toEqual(new Map([[7, 1]]));
    expect(settings.getCurrencyForUser).not.toHaveBeenCalled();
    expect(currency.rate).not.toHaveBeenCalled();
  });

  it('returns a per-owner multiplier into the caller currency', async () => {
    const { service, settings, currency } = makeScope();
    settings.getCurrencyForUser.mockImplementation(async (id: number) =>
      id === 7 ? 'EUR' : 'USD',
    );
    currency.rate.mockResolvedValue(0.9);

    const rates = await service.ratesFor(7, [7, 8]);

    expect(rates.get(7)).toBe(1);
    expect(rates.get(8)).toBe(0.9);
    expect(currency.rate).toHaveBeenCalledWith('USD', 'EUR');
  });
});
