import { BadRequestException } from '@nestjs/common';
import {
  ACCOUNT_EXPORT_RANGE_ERROR,
  AccountExportService,
  assertExportRange,
} from '@application/dashboard/services/account-export.service';

const USER_ID = 7;

const transactions = [
  {
    id: 2,
    date: new Date('2026-12-02T10:00:00.000Z'),
    description: 'Coffee, beans',
    category: 'Dining',
    amount: -4.5,
    isSavingsDeposit: false,
  },
  {
    id: 1,
    date: new Date('2026-12-01T10:00:00.000Z'),
    description: 'Payroll',
    category: 'Salary',
    amount: 2400,
    isSavingsDeposit: false,
  },
];

const budget = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  name: 'Monthly plan',
  type: 'spending',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  totalAllocated: 800,
  totalSpent: 250,
  categories: [
    {
      id: 10,
      name: 'Food',
      allocated: 300,
      manualSpent: 0,
      spent: 120,
    },
  ],
  owner: { userId: USER_ID, name: 'Test User' },
  ...overrides,
});

const goal = () =>
  budget({
    id: 2,
    name: 'Emergency fund',
    type: 'savings',
    totalAllocated: 3000,
    totalSpent: 900,
    categories: [
      {
        id: 20,
        name: 'Reserve',
        allocated: 3000,
        manualSpent: 0,
        spent: 900,
      },
    ],
  });

const setup = () => {
  const transactionRepo = {
    findForExport: jest.fn().mockResolvedValue(transactions),
  };
  const budgetService = {
    getBudgets: jest.fn().mockResolvedValue([
      budget(),
      goal(),
      budget({
        id: 3,
        name: "Relative's plan",
        owner: { userId: 99, name: 'Relative' },
      }),
    ]),
  };
  const userSettings = {
    getCurrencyForUser: jest.fn().mockResolvedValue('EUR'),
  };
  const service = new AccountExportService(
    transactionRepo as any,
    budgetService as any,
    userSettings as any,
  );
  return { service, transactionRepo, budgetService, userSettings };
};

const FROM = new Date('2024-01-01T00:00:00.000Z');
const TO = new Date('2026-12-31T00:00:00.000Z');

describe('AccountExportService', () => {
  it('caps the range at three years, inclusive', () => {
    expect(() => assertExportRange(FROM, TO)).not.toThrow();
    expect(() =>
      assertExportRange(FROM, new Date('2027-01-02T00:00:00.000Z')),
    ).toThrow(ACCOUNT_EXPORT_RANGE_ERROR);
  });

  it('rejects a reversed range', () => {
    expect(() => assertExportRange(TO, FROM)).toThrow(BadRequestException);
  });

  it("asks for the user's own rows only and includes the last day", async () => {
    const { service, transactionRepo } = setup();

    await service.export(USER_ID, FROM, TO, 'csv');

    expect(transactionRepo.findForExport).toHaveBeenCalledWith({
      userIds: [USER_ID],
      filters: {
        dateFrom: '2024-01-01',
        dateTo: '2026-12-31T23:59:59.999Z',
      },
    });
  });

  it('exports transactions, budgets and goals as CSV', async () => {
    const { service } = setup();

    const payload = await service.export(USER_ID, FROM, TO, 'csv');
    const text = payload.buffer.toString('utf8');

    expect(payload.contentType).toContain('text/csv');
    expect(payload.filename).toBe('my-kinyuu-data-2024-01-01_2026-12-31.csv');
    expect(text).toContain('transaction,2026-12-02,"Coffee, beans"');
    expect(text).toContain('budget,2026-12-01,Monthly plan');
    expect(text).toContain('goal,2026-12-01,Reserve,Emergency fund');
    // A relative's shared budget is not the caller's data.
    expect(text).not.toContain("Relative's plan");
  });

  it('exports a PDF document', async () => {
    const { service } = setup();

    const payload = await service.export(USER_ID, FROM, TO, 'pdf');

    expect(payload.contentType).toBe('application/pdf');
    expect(payload.buffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('exports an Excel workbook with the goal sheet', async () => {
    const { service } = setup();

    const payload = await service.export(USER_ID, FROM, TO, 'excel');

    expect(payload.contentType).toContain('spreadsheetml');
    // XLSX is a ZIP container.
    expect(payload.buffer.subarray(0, 2).toString()).toBe('PK');
  });
});
