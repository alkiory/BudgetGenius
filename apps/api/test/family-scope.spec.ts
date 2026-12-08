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

  it('seeds new items as shared only when the member publishes them', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({
      groupId: 42,
      sharesTransactions: true,
      sharesBudgets: false,
    });

    await expect(
      service.sharesNewItemsByDefault(7, 'transactions'),
    ).resolves.toBe(true);
    await expect(service.sharesNewItemsByDefault(7, 'budgets')).resolves.toBe(
      false,
    );
  });

  it('seeds nothing as shared for an account without a family', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue(null);

    await expect(
      service.sharesNewItemsByDefault(7, 'transactions'),
    ).resolves.toBe(false);
  });

  it('lists every group member for the group scope', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue({ groupId: 42 });
    members.find.mockResolvedValue([{ userId: 7 }, { userId: 8 }]);

    await expect(service.groupMemberIds(7)).resolves.toEqual([7, 8]);
    expect(members.find).toHaveBeenCalledWith({
      where: { groupId: 42 },
      select: { userId: true },
    });
  });

  it('has an empty group scope without a family', async () => {
    const { service, members } = makeScope();
    members.findOne.mockResolvedValue(null);

    await expect(service.groupMemberIds(7)).resolves.toEqual([]);
    expect(members.find).not.toHaveBeenCalled();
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
