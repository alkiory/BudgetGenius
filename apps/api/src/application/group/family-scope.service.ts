import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { GroupMember } from '@domain/group/group-member.entity';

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
  ) {}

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
}
