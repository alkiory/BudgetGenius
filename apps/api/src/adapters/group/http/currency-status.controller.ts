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
    // The group panel converts whatever it lists from the owner's currency to
    // the reader's, so the notice follows the group membership rather than a
    // per-row flag: a family that mixes currencies gets warned before anything
    // is published.
    const groupIds = (await this.family.groupMemberIds?.(userId)) ?? [];
    const userIds = [...new Set([userId, ...groupIds])];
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
