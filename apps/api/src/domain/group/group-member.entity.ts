import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../user/user.entity';
import { Group } from './group.entity';

export type GroupMemberRole = 'owner' | 'member';

/**
 * One person in one family. The unique index on `userId` is the rule that
 * makes this stage simple: an account belongs to a single family at a time, so
 * every shared query can start from the caller instead of asking which group
 * they mean. Lifting that rule later means dropping the index and adding a
 * group selector to the client.
 *
 * The unique index on (`groupId`, `userId`) stops the same person from being
 * added twice, which is what a double-tap on an invite link would otherwise do.
 */
@Entity('group_members')
@Index('UQ_group_members_group_user', ['groupId', 'userId'], { unique: true })
@Index('UQ_group_members_user', ['userId'], { unique: true })
export class GroupMember {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  groupId: number;

  @Column({ type: 'integer' })
  userId: number;

  @Column({ length: 10, default: 'member' })
  role: GroupMemberRole;

  @CreateDateColumn({ type: 'timestamp', name: 'joinedAt' })
  joinedAt: Date;

  /**
   * What this person shows the family. Both start off, so joining a family
   * shares nothing until the person says so; the client asks on the way in and
   * this can be changed at any time afterwards.
   */
  @Column({ default: false })
  sharesTransactions: boolean;

  /** Budgets, including the savings ones: money set aside is still money. */
  @Column({ default: false })
  sharesBudgets: boolean;

  @ManyToOne(() => Group, (group) => group.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'groupId' })
  group?: Group;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;
}
