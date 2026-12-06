import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { CurrencyService } from '@infrastructure/currency/currency.service';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

/**
 * Whether this account is currently reading converted family money, and how
 * fresh the rate behind it is. The client only needs one call: a user with no
 * family, or whose family all uses the same currency, never sees a notice.
 */
@Controller('currency')
@UseGuards(JwtAuthGuard)
export class CurrencyStatusController {
  constructor(
    private readonly family: FamilyScopeService,
    private readonly currency: CurrencyService,
  ) {}

  @Get('status')
  async status(@Req() req) {
    const userId = req.user.userId;
    const [transactionIds, budgetIds] = await Promise.all([
      this.family.visibleUserIds(userId, 'transactions'),
      this.family.visibleUserIds(userId, 'budgets'),
    ]);
    const userIds = [...new Set([...transactionIds, ...budgetIds])];
    const rates = await this.family.ratesFor(userId, userIds);
    const conversionActive = [...rates.values()].some(
      (rate) => Math.abs(rate - 1) > 1e-9,
    );

    if (!conversionActive) {
      return { conversionActive: false, source: null, fetchedAt: null };
    }

    const latest = await this.currency.getRates();
    return {
      conversionActive: true,
      source: latest.source,
      fetchedAt: latest.fetchedAt,
    };
  }
}
