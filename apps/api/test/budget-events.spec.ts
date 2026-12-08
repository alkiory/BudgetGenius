import { BudgetService } from '@application/dashboard/services/budget.service';
import {
  GroupEvent,
  GroupEventsService,
} from '@application/group/group-events.service';

/**
 * Budgets are listed for the whole family while their owner shares them, so a
 * write has to wake the other members' open screens. The nudge is only an
 * accelerator (the revision poll is the safety net), which is why a failing
 * notification must never turn a committed budget into an error.
 */
const makeService = (groupIdForSharing: number | null | Error) => {
  const events = new GroupEventsService();
  const received: GroupEvent[] = [];
  const subscription = events
    .stream(12)
    .subscribe((event) => received.push(event));

  const repo = {
    createBudget: jest.fn(async (budget: Record<string, unknown>) => ({
      ...budget,
      id: 5,
    })),
    updateBudget: jest.fn(async (budget: Record<string, unknown>) => budget),
    deleteBudget: jest.fn(async () => undefined),
    findById: jest.fn(async () => ({
      id: 5,
      name: 'Casa',
      type: 'spending',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      categories: [],
    })),
  };
  const userRepo = {
    findById: jest.fn(async () => ({ id: 1, budgets: [] })),
  };
  const family = {
    groupIdForSharing: jest.fn(async () => {
      if (groupIdForSharing instanceof Error) throw groupIdForSharing;
      return groupIdForSharing;
    }),
  };

  const service = new BudgetService(
    repo as never,
    repo as never,
    userRepo as never,
    { log: jest.fn(), warn: jest.fn() } as never,
    {} as never,
    family as never,
    events,
  );

  return { service, received, subscription };
};

const createDto = () =>
  ({
    name: 'Casa',
    period: 'monthly',
    startDate: new Date('2026-12-01'),
    endDate: new Date('2026-12-31'),
    totalAllocated: 300,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as never;

describe('BudgetService family nudge', () => {
  it('publishes a shared-data event when the owner shares budgets', async () => {
    const { service, received, subscription } = makeService(12);

    await service.createBudget(1, createDto());
    await service.deleteBudget(1, 5);

    expect(received).toHaveLength(2);
    expect(received.every((event) => event.type === 'data')).toBe(true);

    subscription.unsubscribe();
  });

  it('stays silent when the owner keeps budgets private', async () => {
    const { service, received, subscription } = makeService(null);

    await service.createBudget(1, createDto());

    expect(received).toHaveLength(0);

    subscription.unsubscribe();
  });

  it('does not fail the write when the notification cannot be resolved', async () => {
    const { service, received, subscription } = makeService(
      new Error('database down'),
    );

    await expect(service.createBudget(1, createDto())).resolves.toMatchObject({
      id: 5,
    });
    expect(received).toHaveLength(0);

    subscription.unsubscribe();
  });
});
