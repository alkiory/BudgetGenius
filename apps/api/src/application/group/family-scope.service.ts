import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { GroupMember } from '@domain/group/group-member.entity';
import { CurrencyService } from '@infrastructure/currency/currency.service';
import { UserSettingsService } from '@application/user/user-settings.service';

/** The two things a member can publish, one per sharing flag. */
export type SharedResource = 'transactions' | 'budgets';

/**
 * Turns a caller into the list of accounts a query may read.
 *
 * The caller always sees their own rows. Another member appears only when
 * their flag for the resource at hand is on, so a private member is not
 * filtered out later: their id never reaches the query in the first place.
 * That is the whole privacy rule, kept in one place so every dashboard and
 * list cannot invent a different version of it.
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
   * nobody else does, so there is no family stream to wake. Kept next to
   * `visibleUserIds` so publishing and reading use the same privacy rule.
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

  async visibleUserIds(
    userId: number,
    resource: SharedResource,
  ): Promise<number[]> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) return [userId];

    const where: FindOptionsWhere<GroupMember> = {
      groupId: membership.groupId,
    };
    if (resource === 'transactions') {
      where.sharesTransactions = true;
    } else {
      where.sharesBudgets = true;
    }

    const shared = await this.members.find({ where, select: { userId: true } });
    const ids = new Set<number>([userId]);
    for (const member of shared) ids.add(member.userId);
    return [...ids];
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
