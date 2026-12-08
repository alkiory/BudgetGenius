import { OverviewRepository } from '@adapters/dashboard/persistence/overview.repository';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { OwnedRow } from '@adapters/dashboard/persistence/row-owner';
import { Transaction } from '@domain/dashboard/transaction.entity';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { Budget } from '@domain/dashboard/budget.entity';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import {
  DashboardPeriod,
  DashboardPeriodQuery,
  resolveDashboardPeriod,
} from './dashboard-period';
import { DashboardScope, isGroupScope } from './dashboard-scope';

const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const needsConversion = (rates: Map<number, number>): boolean =>
  [...rates.values()].some((rate) => Math.abs(rate - 1) > 1e-9);

export interface RecentSummary {
  transactions: Array<OwnedRow<Transaction>>;
  aggregate: {
    income: number;
    expense: number;
    net: number;
  };
}

@Injectable()
export class OverviewService {
  constructor(
    private dataSource: DataSource,
    private readonly repo: OverviewRepository,
    private readonly txRepo: TransactionRepository,
    private readonly family: FamilyScopeService,
    private readonly settings: UserSettingsService,
  ) {}

  /** Resolves the explicit range or the current month in the user's zone. */
  private async resolvePeriod(
    userId: number,
    query: DashboardPeriodQuery,
  ): Promise<DashboardPeriod> {
    const settings = await this.settings.getOrCreateSettings(userId);
    return resolveDashboardPeriod(query, settings.timezone);
  }

  /** Every member id in the caller's family, or the caller alone. */
  private async groupIds(userId: number): Promise<number[]> {
    const ids = await this.family.groupMemberIds(userId);
    return ids.length ? ids : [userId];
  }

  async getOverview(
    userId: number,
    periodQuery: DashboardPeriodQuery = {},
    scope: DashboardScope = 'personal',
  ): Promise<{
    income: number;
    expenses: number;
    balance: number;
    period: string;
  }> {
    const period = await this.resolvePeriod(userId, periodQuery);
    const { start, end } = period;
    const group = isGroupScope(scope);
    // A personal read never sees another account. The family panel reads the
    // members' rows, narrowed below to the ones each member published.
    const userIds = group ? await this.groupIds(userId) : [userId];
    const rates = await this.family.ratesFor?.(userId, userIds);

    if (!rates || !needsConversion(rates)) {
      // sum of income transactions
      const { income } = await this.dataSource
        .getRepository('transactions')
        .createQueryBuilder('t')
        .select('SUM(t.amount)', 'income')
        .where('t.userId = ANY(:userIds) AND t.amount > 0', { userIds })
        .andWhere('t.date >= :start AND t.date <= :end', { start, end })
        .andWhere(group ? 't."isShared" = true' : 'TRUE')
        .getRawOne();

      // sum of expenses (negative amounts)
      const { expenses } = await this.dataSource
        .getRepository(Transaction)
        .createQueryBuilder('t')
        .select('SUM(t.amount)', 'expenses')
        // Savings deposits are transfers to the user's own goal, not spending.
        // Match the link to a savings budget, not the category label: imported
        // transactions labelled "Savings" are ordinary spending.
        .leftJoin(BudgetCategory, 'bc', 'bc.id = t."budgetCategoryId"')
        .leftJoin(Budget, 'b', 'b.id = bc."budgetId"')
        .where('t.userId = ANY(:userIds) AND t.amount < 0', { userIds })
        .andWhere('t.date >= :start AND t.date <= :end', { start, end })
        .andWhere(group ? 't."isShared" = true' : 'TRUE')
        .andWhere('t."isSavingsDeposit" = false')
        .andWhere("(b.type IS NULL OR b.type <> 'savings')")
        .getRawOne();

      const inc = parseFloat(income) || 0;
      const exp = Math.abs(parseFloat(expenses) || 0);
      return {
        income: inc,
        expenses: exp,
        balance: inc - exp,
        period: start,
      };
    }

    const rateOf = (ownerId: number) => rates.get(ownerId) ?? 1;
    const [incomeRows, expenseRows] = await Promise.all([
      this.dataSource
        .getRepository('transactions')
        .createQueryBuilder('t')
        .select('t.userId', 'userId')
        .addSelect('SUM(t.amount)', 'income')
        .where('t.userId = ANY(:userIds) AND t.amount > 0', { userIds })
        .andWhere('t.date >= :start AND t.date <= :end', { start, end })
        .andWhere(group ? 't."isShared" = true' : 'TRUE')
        .groupBy('t.userId')
        .getRawMany<{ userId: string; income: string | null }>(),
      this.dataSource
        .getRepository(Transaction)
        .createQueryBuilder('t')
        .select('t.userId', 'userId')
        .addSelect('SUM(t.amount)', 'expenses')
        .leftJoin(BudgetCategory, 'bc', 'bc.id = t."budgetCategoryId"')
        .leftJoin(Budget, 'b', 'b.id = bc."budgetId"')
        .where('t.userId = ANY(:userIds) AND t.amount < 0', { userIds })
        .andWhere('t.date >= :start AND t.date <= :end', { start, end })
        .andWhere(group ? 't."isShared" = true' : 'TRUE')
        .andWhere('t."isSavingsDeposit" = false')
        .andWhere("(b.type IS NULL OR b.type <> 'savings')")
        .groupBy('t.userId')
        .getRawMany<{ userId: string; expenses: string | null }>(),
    ]);

    const inc = incomeRows.reduce(
      (sum, row) =>
        sum + (Number(row.income) || 0) * rateOf(Number(row.userId)),
      0,
    );
    const exp = Math.abs(
      expenseRows.reduce(
        (sum, row) =>
          sum + (Number(row.expenses) || 0) * rateOf(Number(row.userId)),
        0,
      ),
    );
    return {
      income: roundMoney(inc),
      expenses: roundMoney(exp),
      balance: roundMoney(inc - exp),
      period: start,
    };
  }

  async getExpenseBreakdown(
    userId: number,
    periodQuery: DashboardPeriodQuery = {},
  ) {
    const period = await this.resolvePeriod(userId, periodQuery);
    const { start, end } = period;
    const userIds = [userId];
    const rates = await this.family.ratesFor?.(userId, userIds);
    let byCat: Array<{ name: string; value: number }>;

    if (!rates || !needsConversion(rates)) {
      byCat = await this.repo.getExpensesByCategory(userIds, start, end);
    } else {
      // Group by owner first so each bucket is converted before the category
      // totals are added; converting the merged total is not the same thing
      // when the sign or rounding differs per currency.
      const slices = await Promise.all(
        userIds.map(async (ownerId) => ({
          ownerId,
          rows: await this.repo.getExpensesByCategory([ownerId], start, end),
        })),
      );
      const merged = new Map<string, number>();
      for (const { ownerId, rows } of slices) {
        const rate = rates.get(ownerId) ?? 1;
        for (const row of rows) {
          merged.set(row.name, (merged.get(row.name) ?? 0) + row.value * rate);
        }
      }
      // Keep the converted category values exact; the response total is
      // rounded once below and each row is formatted at the edge. Rounding
      // every category first can make their sum differ by a cent from the
      // all-time aggregate computed from the same rows.
      byCat = [...merged.entries()].map(([name, value]) => ({ name, value }));
    }

    const total = roundMoney(byCat.reduce((sum, c) => sum + c.value, 0));
    // Find the largest category
    const largest = byCat.reduce(
      (prev, curr) => (curr.value > prev.value ? curr : prev),
      { name: '', value: 0 },
    );
    // Format the largest category
    largest.name = largest.name || 'No category yet';
    largest.value = largest.value || 0;
    // Format the byCat array
    const byCatFormatted = byCat.map((cat) => ({
      name: cat.name || 'No category yet',
      value: cat.value,
    }));
    return {
      total,
      byCategory: byCatFormatted,
      largest,
      // Date-only start of the inclusive range; the client formats the month
      // in the active locale instead of receiving an English day label.
      period: start,
    };
  }

  /**
   * Combines a recent-transaction slice (size = `limit`) with the
   * income/expense/net aggregate for the dashboard period (by default, the
   * current month). The slice itself stays a recent ledger window; its
   * aggregate no longer claims to be all-time.
   *
   * Both lookups are read-only against `transactions` and dispatched via
   * Promise.all for latency; reads are taken from a snapshot so concurrent
   * writes during this call are tolerated (eventual consistency on the
   * client). Don't serialise the two queries unless you have a reason —
   * the parallelism is intentional.
   */
  async getRecentSummary(
    userId: number,
    limit: number,
    periodQuery: DashboardPeriodQuery = {},
    scope: DashboardScope = 'personal',
  ): Promise<RecentSummary> {
    const period = await this.resolvePeriod(userId, periodQuery);
    const group = isGroupScope(scope);
    const userIds = group ? await this.groupIds(userId) : [userId];
    const rates = await this.family.ratesFor?.(userId, userIds);

    if (!rates || !needsConversion(rates)) {
      const [aggregate, { transactions }] = await Promise.all([
        this.repo.getAggregate(
          userIds,
          period.start,
          period.end,
          group,
        ),
        this.txRepo.findAndCount({
          offset: 0,
          limit,
          userId,
          userIds,
          sharedOnly: group,
        }),
      ]);
      return { transactions, aggregate };
    }

    const rateOf = (ownerId: number) => rates.get(ownerId) ?? 1;
    const [buckets, { transactions }] = await Promise.all([
      this.repo.getAggregateByUser(
        userIds,
        period.start,
        period.end,
        group,
      ),
      this.txRepo.findAndCount({
        offset: 0,
        limit,
        userId,
        userIds,
        sharedOnly: group,
      }),
    ]);
    const income = buckets.reduce(
      (sum, bucket) => sum + bucket.income * rateOf(bucket.userId),
      0,
    );
    const expense = buckets.reduce(
      (sum, bucket) => sum + bucket.expense * rateOf(bucket.userId),
      0,
    );

    return {
      transactions: transactions.map((row) => {
        const rate = rateOf(row.owner.userId);
        return rate === 1
          ? row
          : { ...row, amount: roundMoney(row.amount * rate) };
      }),
      aggregate: {
        income: roundMoney(income),
        expense: roundMoney(expense),
        net: roundMoney(income - expense),
      },
    };
  }
}
