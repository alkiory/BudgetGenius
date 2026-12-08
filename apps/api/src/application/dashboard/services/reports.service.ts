import { ReportRepository } from '@adapters/dashboard/persistence/reports.repository';
import { Injectable } from '@nestjs/common';

type MonthlyRow = {
  month: string;
  monthKey?: string;
  income: number;
  expenses: number;
};

type CategoryRow = {
  category: string;
  expenses: number;
  income: number;
};

/**
 * Reads report data from the database. It used to also generate insights with
 * OpenAI's API; `/reports/insights` now returns the metrics below, and Finny is
 * the only place that talks to an AI provider (through the backoffice keys).
 *
 * Every read uses the caller's own ledger, the same rule as the personal
 * dashboard: joining a family must not change what "my reports" say. What the
 * family shares lives in the group panel, and the two surfaces never mix.
 */
@Injectable()
export class ReportService {
  constructor(private repo: ReportRepository) {}

  private async scope(userId: number) {
    // One owner, so there is nothing to convert: the rows are already in the
    // caller's currency.
    return { userIds: [userId], rateOf: (_ownerId: number) => 1 };
  }

  private mergeMonthly(
    slices: Array<{ ownerId: number; rows: MonthlyRow[] }>,
    rateOf: (ownerId: number) => number,
  ): MonthlyRow[] {
    const merged = new Map<string, MonthlyRow>();
    for (const { ownerId, rows } of slices) {
      const rate = rateOf(ownerId);
      for (const row of rows) {
        const key = row.monthKey ?? row.month;
        const current = merged.get(key);
        const income = (Number(row.income) || 0) * rate;
        const expenses = (Number(row.expenses) || 0) * rate;
        if (current) {
          current.income += income;
          current.expenses += expenses;
        } else {
          merged.set(key, {
            month: row.month,
            monthKey: row.monthKey,
            income,
            expenses,
          });
        }
      }
    }

    const MONTHS = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return [...merged.values()].sort((a, b) => {
      if (a.monthKey && b.monthKey) return a.monthKey.localeCompare(b.monthKey);
      return MONTHS.indexOf(a.month.slice(0, 3)) - MONTHS.indexOf(b.month.slice(0, 3));
    });
  }

  async getOverview({ year, userId }: { year: number; userId: number }) {
    const { userIds, rateOf } = await this.scope(userId);
    const slices = await Promise.all(
      userIds.map(async (ownerId) => ({
        ownerId,
        rows: await this.repo.getMonthlyOverview(year, ownerId),
      })),
    );
    return this.mergeMonthly(slices, rateOf).map((row) => ({
      month: row.month,
      income: row.income,
      expenses: row.expenses,
    }));
  }

  async getOverviewForRange({
    start,
    end,
    userId,
  }: {
    start: Date;
    end: Date;
    userId: number;
  }) {
    const { userIds, rateOf } = await this.scope(userId);
    const slices = await Promise.all(
      userIds.map(async (ownerId) => ({
        ownerId,
        rows: await this.repo.getMonthlyOverviewForRange(
          start,
          end,
          ownerId,
        ),
      })),
    );
    return this.mergeMonthly(slices, rateOf).map((row) => ({
      month: row.month,
      monthKey: row.monthKey,
      income: row.income,
      expenses: row.expenses,
    }));
  }

  async getByCategory({
    start,
    end,
    userId,
  }: {
    start: Date;
    end: Date;
    userId: number;
  }) {
    const { userIds, rateOf } = await this.scope(userId);
    const slices = await Promise.all(
      userIds.map(async (ownerId) => ({
        ownerId,
        rows: await this.repo.getCategoryBreakdowns(start, end, ownerId),
      })),
    );

    const merged = new Map<string, CategoryRow>();
    for (const { ownerId, rows } of slices) {
      const rate = rateOf(ownerId);
      for (const row of rows) {
        const current = merged.get(row.category);
        const expenses = (Number(row.expenses) || 0) * rate;
        const income = (Number(row.income) || 0) * rate;
        if (current) {
          current.expenses += expenses;
          current.income += income;
        } else {
          merged.set(row.category, {
            category: row.category,
            expenses,
            income,
          });
        }
      }
    }

    const rows = [...merged.values()];
    return {
      expenses: rows
        .map((row) => ({ category: row.category, total: row.expenses }))
        .filter((row) => row.total > 0),
      incomeSources: rows
        .map((row) => ({ category: row.category, amount: row.income }))
        .filter((row) => row.amount > 0),
    };
  }

  async getWeekly({
    userId,
    start,
    end,
  }: {
    userId: number;
    start?: Date;
    end?: Date;
  }) {
    const { userIds, rateOf } = await this.scope(userId);
    const slices = await Promise.all(
      userIds.map(async (ownerId) => ({
        ownerId,
        rows: await this.repo.getWeeklyTrend(ownerId, start, end),
      })),
    );

    const merged = new Map<string, number>();
    for (const { ownerId, rows } of slices) {
      const rate = rateOf(ownerId);
      for (const row of rows) {
        merged.set(
          row.day,
          (merged.get(row.day) ?? 0) + (Number(row.amount) || 0) * rate,
        );
      }
    }
    return [...merged.entries()].map(([day, amount]) => ({ day, amount }));
  }

  async getSavings({ year, userId }: { year: number; userId: number }) {
    const overview = await this.getOverview({ year, userId });
    return overview.map((row) => ({
      month: row.month,
      savings: row.income - row.expenses,
    }));
  }

  async getFinancialMetrics({ year, userId }: { year: number; userId: number }) {
    const monthly = await this.getOverview({ year, userId });
    const income = monthly.reduce((sum, row) => sum + row.income, 0);
    const expenses = monthly.reduce((sum, row) => sum + row.expenses, 0);
    const currentYear = new Date().getFullYear();
    const monthsElapsed =
      year < currentYear
        ? 12
        : year === currentYear
          ? new Date().getMonth() + 1
          : 0;

    return {
      spent: expenses,
      averageAmountExpenses: monthsElapsed > 0 ? expenses / monthsElapsed : 0,
      expenseToIncomeRatio: income > 0 ? (expenses / income) * 100 : 0,
    };
  }
}
