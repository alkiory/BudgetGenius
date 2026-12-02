import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { Group } from '@domain/group/group.entity';
import { GroupMember, GroupMemberRole } from '@domain/group/group-member.entity';
import { GroupInvite } from '@domain/group/group-invite.entity';

/**
 * Three people per family in this stage. It is a hard limit: the fourth join
 * is refused, and an invite created while there was room does not bypass it.
 * Counting members rather than invites means pending codes never hold a seat.
 */
export const GROUP_MEMBER_LIMIT = 3;
export const GROUP_NAME_MAX_LENGTH = 60;
const INVITE_TTL_DAYS = 7;
const INVITE_CODE_PATTERN = /^[A-Z0-9]{10}$/;

/** Which of a member's numbers the family is allowed to see. */
export interface MemberSharing {
  transactions: boolean;
  budgets: boolean;
}

export interface GroupMemberView {
  userId: number;
  name: string;
  role: GroupMemberRole;
  joinedAt: Date;
  /** Published so the family panel can show who shares what, and so the
   *  caller can see their own current answer. */
  sharing: MemberSharing;
}

export interface GroupView {
  id: number;
  name: string;
  ownerId: number | null;
  /** The caller's role, so the client knows whether it can manage the family. */
  role: GroupMemberRole;
  seatsLeft: number;
  members: GroupMemberView[];
}

@Injectable()
export class GroupService {
  constructor(
    @InjectRepository(Group)
    private readonly groups: Repository<Group>,
    @InjectRepository(GroupMember)
    private readonly members: Repository<GroupMember>,
    @InjectRepository(GroupInvite)
    private readonly invites: Repository<GroupInvite>,
    private readonly dataSource: DataSource,
  ) {}

  /** The caller's family, or null when they have not joined one. */
  async getMine(userId: number): Promise<GroupView | null> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) return null;

    const group = await this.groups.findOne({ where: { id: membership.groupId } });
    if (!group) return null;

    const members = await this.members.find({
      where: { groupId: group.id },
      relations: { user: true },
      order: { joinedAt: 'ASC' },
    });

    // The owner's account is gone (or they left through a path that did not
    // promote anyone): the family cannot stay ownerless, so the earliest
    // remaining member takes it. An empty family is removed instead of left
    // behind as a row nobody can reach.
    if (!members.some((member) => member.userId === group.ownerId)) {
      if (members.length === 0) {
        await this.groups.delete({ id: group.id });
        return null;
      }
      const heir = members[0];
      await this.members.update({ id: heir.id }, { role: 'owner' });
      await this.groups.update({ id: group.id }, { ownerId: heir.userId });
      group.ownerId = heir.userId;
      heir.role = 'owner';
    }

    return {
      id: group.id,
      name: group.name,
      ownerId: group.ownerId,
      role:
        members.find((member) => member.userId === userId)?.role ??
        membership.role,
      seatsLeft: Math.max(0, GROUP_MEMBER_LIMIT - members.length),
      members: members.map((member) => ({
        userId: member.userId,
        name: member.user?.name ?? '',
        role: member.role,
        joinedAt: member.joinedAt,
        sharing: toSharing(member),
      })),
    };
  }

  /**
   * Creates the family and makes the caller its owner. Refuses when the caller
   * already belongs to one: the unique index on `userId` would reject the
   * membership anyway, and answering 409 with that explanation is friendlier
   * than a constraint error.
   */
  async create(userId: number, name: string): Promise<GroupView> {
    const cleanName = (name ?? '').trim();
    if (!cleanName) {
      throw new BadRequestException('A family needs a name.');
    }
    if (cleanName.length > GROUP_NAME_MAX_LENGTH) {
      throw new BadRequestException(
        `A family name holds up to ${GROUP_NAME_MAX_LENGTH} characters.`,
      );
    }
    await this.assertNotInAGroup(userId);

    try {
      await this.dataSource.transaction(async (manager) => {
        const group = await manager.save(
          manager.create(Group, { name: cleanName, ownerId: userId }),
        );
        await manager.save(
          manager.create(GroupMember, {
            groupId: group.id,
            userId,
            role: 'owner' as GroupMemberRole,
          }),
        );
      });
    } catch (error) {
      // Two creates racing past the check above both reach the unique index on
      // `userId`; the loser gets the same 409 as a sequential second attempt
      // instead of a 500 with a constraint name in it.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'This account already belongs to a family. Leave it before creating another.',
        );
      }
      throw error;
    }

    const view = await this.getMine(userId);
    if (!view) {
      throw new ConflictException('The family could not be created.');
    }
    return view;
  }

  /**
   * Hands out one code for one more person. Any member may invite; the code is
   * refused up front when there is no room left, so an invitation is never
   * sent that cannot be used.
   */
  async createInvite(userId: number): Promise<{ code: string; expiresAt: Date }> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) {
      throw new NotFoundException('You do not belong to a family yet.');
    }

    const size = await this.members.count({ where: { groupId: membership.groupId } });
    if (size >= GROUP_MEMBER_LIMIT) {
      throw new ConflictException(
        `A family holds ${GROUP_MEMBER_LIMIT} people. There is no room for another invitation.`,
      );
    }

    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
    const invite = await this.invites.save(
      this.invites.create({
        groupId: membership.groupId,
        code: this.newInviteCode(),
        createdByUserId: userId,
        expiresAt,
        acceptedAt: null,
        acceptedByUserId: null,
      }),
    );

    return { code: invite.code, expiresAt: invite.expiresAt };
  }

  /**
   * Joins with a code. The invite is read with a write lock so two people
   * racing on the same code cannot both take it, and the seat count is read
   * inside the same transaction as the insert for the same reason.
   */
  async accept(
    userId: number,
    rawCode: string,
    sharing: Partial<MemberSharing> = {},
  ): Promise<GroupView> {
    const code = (rawCode ?? '').trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(code)) {
      throw new NotFoundException('That invitation code is not valid.');
    }
    await this.assertNotInAGroup(userId);

    try {
      await this.dataSource.transaction(async (manager) => {
        const invite = await manager.findOne(GroupInvite, {
          where: { code },
          lock: { mode: 'pessimistic_write' },
        });
        if (!invite) {
          throw new NotFoundException('That invitation code is not valid.');
        }
        if (invite.acceptedAt) {
          throw new ConflictException('That invitation has already been used.');
        }
        if (invite.expiresAt.getTime() <= Date.now()) {
          throw new GoneException('That invitation has expired.');
        }

        const size = await manager.count(GroupMember, {
          where: { groupId: invite.groupId },
        });
        if (size >= GROUP_MEMBER_LIMIT) {
          throw new ConflictException(
            `A family holds ${GROUP_MEMBER_LIMIT} people and this one is full.`,
          );
        }

        await manager.save(
          manager.create(GroupMember, {
            groupId: invite.groupId,
            userId,
            role: 'member' as GroupMemberRole,
            sharesTransactions: sharing.transactions ?? false,
            sharesBudgets: sharing.budgets ?? false,
          }),
        );
        await manager.update(GroupInvite, invite.id, {
          acceptedAt: new Date(),
          acceptedByUserId: userId,
        });
      });
    } catch (error) {
      // Same race as `create`, one table over: the second caller to arrive with
      // a code loses on `UQ_group_members_user` and hears 409.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'This account already belongs to a family. Leave it before joining another.',
        );
      }
      throw error;
    }

    const view = await this.getMine(userId);
    if (!view) {
      throw new ConflictException('The invitation could not be accepted.');
    }
    return view;
  }

  /**
   * Leaves the family. The last person out takes the group, its invites and
   * any pending codes with them; when the owner leaves while others stay, the
   * earliest remaining member becomes the owner so the family is never
   * ownerless.
   */
  async leave(userId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const membership = await manager.findOne(GroupMember, {
        where: { userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership) {
        throw new NotFoundException('You do not belong to a family yet.');
      }

      await manager.delete(GroupMember, { id: membership.id });

      const remaining = await manager.find(GroupMember, {
        where: { groupId: membership.groupId },
        order: { joinedAt: 'ASC' },
      });

      if (remaining.length === 0) {
        await manager.delete(Group, { id: membership.groupId });
        return;
      }

      if (membership.role === 'owner') {
        await manager.update(GroupMember, remaining[0].id, { role: 'owner' });
        await manager.update(Group, { id: membership.groupId }, {
          ownerId: remaining[0].userId,
        });
      }
    });
  }

  /**
   * Changes what the caller shows the family. Only the caller's row moves: no
   * route accepts another member's id, so nobody can publish somebody else's
   * numbers on their behalf.
   */
  async updateSharing(
    userId: number,
    changes: Partial<MemberSharing>,
  ): Promise<MemberSharing> {
    const membership = await this.members.findOne({ where: { userId } });
    if (!membership) {
      throw new NotFoundException('You do not belong to a family yet.');
    }

    const patch: Partial<GroupMember> = {};
    if (typeof changes.transactions === 'boolean') {
      patch.sharesTransactions = changes.transactions;
    }
    if (typeof changes.budgets === 'boolean') {
      patch.sharesBudgets = changes.budgets;
    }

    // Sending neither is a read, not an error: the client can ask for the
    // current answer without inventing a value.
    if (Object.keys(patch).length > 0) {
      await this.members.update({ id: membership.id }, patch);
    }

    return toSharing({ ...membership, ...patch } as GroupMember);
  }

  private async assertNotInAGroup(userId: number): Promise<void> {
    const existing = await this.members.findOne({ where: { userId } });
    if (existing) {
      throw new ConflictException(
        'This account already belongs to a family. Leave it before joining another.',
      );
    }
  }

  /**
   * Ten characters from an unambiguous alphabet: no `0/O` or `1/I` pair to
   * mistype when someone reads the code out loud.
   */
  private newInviteCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(10);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
  }
}

function toSharing(member: GroupMember): MemberSharing {
  return {
    transactions: Boolean(member.sharesTransactions),
    budgets: Boolean(member.sharesBudgets),
  };
}

/** 23505 is PostgreSQL's `unique_violation`. */
function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error as QueryFailedError & { driverError?: { code?: string } })
    .driverError?.code;
  return code === '23505';
}
