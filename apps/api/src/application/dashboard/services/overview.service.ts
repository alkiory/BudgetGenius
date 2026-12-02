import { OverviewRepository } from '@adapters/dashboard/persistence/overview.repository';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { OwnedRow } from '@adapters/dashboard/persistence/row-owner';
import { Transaction } from '@domain/dashboard/transaction.entity';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { Budget } from '@domain/dashboard/budget.entity';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FamilyScopeService } from '@application/group/family-scope.service';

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
  ) {}

  async getOverview(userId: number): Promise<{
    income: number;
    expenses: number;
    balance: number;
    period: Date;
  }> {
    // The caller's own numbers plus whatever their family published about
    // transactions; a member who kept them private is not in this list, so
    // their rows are never summed here.
    const userIds = await this.family.visibleUserIds(userId, 'transactions');

    // sum of income transactions
    const { income } = await this.dataSource
      .getRepository('transactions')
      .createQueryBuilder('t')
      .select('SUM(t.amount)', 'income')
      .where('t.userId = ANY(:userIds) AND t.amount > 0', { userIds })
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
      .andWhere("(b.type IS NULL OR b.type <> 'savings')")
      .getRawOne();

    const inc = parseFloat(income) || 0;
    const exp = Math.abs(parseFloat(expenses) || 0);
    return {
      income: inc,
      expenses: exp,
      balance: inc - exp,
      period: new Date(),
    };
  }

  async getExpenseBreakdown(userId: number) {
    const userIds = await this.family.visibleUserIds(userId, 'transactions');
    const byCat = await this.repo.getExpensesByCategory(userIds);
    const total = byCat.reduce((sum, c) => sum + c.value, 0);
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
    // Add the period
    const period = new Date();
    const periodFormatted = period.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return {
      total,
      byCategory: byCatFormatted,
      largest,
      period: periodFormatted,
    };
  }

  /**
   * Combines a recent-transaction slice (size = `limit`) with the user's
   * all-time aggregate (income/expense/net) in a single response payload
   * for the dashboard widget. SQL aggregation backs the totals so they
   * reflect every transaction the user owns — not a per-page sample.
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
  ): Promise<RecentSummary> {
    const userIds = await this.family.visibleUserIds(userId, 'transactions');
    const [aggregate, { transactions }] = await Promise.all([
      this.repo.getAllTimeAggregate(userIds),
      this.txRepo.findAndCount({ offset: 0, limit, userId, userIds }),
    ]);

    return { transactions, aggregate };
  }
}
