import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GroupMember } from '@domain/group/group-member.entity';
import { CurrencyService } from '@infrastructure/currency/currency.service';
import { UserSettingsService } from '@application/user/user-settings.service';

/** The two things a member can publish, one per sharing flag. */
export type SharedResource = 'transactions' | 'budgets';

/**
 * The family membership rule, in one place.
 *
 * Personal screens read only the caller's own rows; the group panel reads the
 * rows its members marked with `isShared`. The per-member switches no longer
 * gate data — they only decide what a newly created item starts as — so every
 * dashboard and list resolves membership here instead of inventing its own
 * version of who sees what.
 */
@Injectable()
export class FamilyScopeService {
  constructor(
    @InjectRepository(GroupMember)
    private readonly members: Repository<GroupMember>,
    private readonly settings: UserSettingsService,
    private readonly currency: CurrencyService,
  ) {}

  /**
   * The family channel this account may publish a change to, if any.
   *
   * A member who keeps the resource private still sees their own data, but
   * nothing of theirs reaches the group panel, so there is no family stream to
   * wake. Kept next to `sharesNewItemsByDefault` so the switch that seeds a
   * new item and the one that wakes the family read the same setting.
   */
  async groupIdForSharing(
    userId: number,
    resource: SharedResource,
  ): Promise<number | null> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) return null;
    const shares =
      resource === 'transactions'
        ? membership.sharesTransactions
        : membership.sharesBudgets;
    return shares ? membership.groupId : null;
  }

  /**
   * Whether the caller wants new items published to the family by default.
   *
   * The group panel reads the per-item flag, so this only seeds `isShared`
   * when something is created: the item can still opt in or out, and nothing
   * already saved changes when the switch is flipped.
   */
  async sharesNewItemsByDefault(
    userId: number,
    resource: SharedResource,
  ): Promise<boolean> {
    return (await this.groupIdForSharing(userId, resource)) !== null;
  }

  /**
   * Every member ID in the caller's group, or `[]` when the caller does not
   * belong to a group. Used by `scope=group` queries.
   */
  async groupMemberIds(userId: number): Promise<number[]> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) return [];
    const members = await this.members.find({
      where: { groupId: membership.groupId },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  /**
   * Group member IDs whose account-wide `sharesTransactions` flag is enabled.
   */
  async sharedTransactionUserIds(userId: number): Promise<number[]> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) return [];
    const members = await this.members.find({
      where: { groupId: membership.groupId, sharesTransactions: true },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  /**
   * Per-owner multiplier from that owner's currency into the caller's
   * currency. A family dashboard mixes rows saved by people who chose
   * different profile currencies; every aggregate has to be brought to the
   * reader's unit before it is summed, otherwise € and $ are added as if they
   * were the same number.
   *
   * A one-person scope never hits the rate provider: the caller's own rows are
   * already in the caller's currency.
   */
  async ratesFor(
    userId: number,
    userIds: number[],
  ): Promise<Map<number, number>> {
    const ids = [...new Set(userIds)];
    const rates = new Map<number, number>();
    if (ids.length <= 1) {
      rates.set(userId, 1);
      return rates;
    }

    const target = await this.settings.getCurrencyForUser(userId);
    await Promise.all(
      ids.map(async (ownerId) => {
        if (ownerId === userId) {
          rates.set(ownerId, 1);
          return;
        }
        const source = await this.settings.getCurrencyForUser(ownerId);
        rates.set(ownerId, await this.currency.rate(source, target));
      }),
    );
    return rates;
  }
}
