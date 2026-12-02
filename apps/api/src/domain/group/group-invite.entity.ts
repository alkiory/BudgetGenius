import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Group } from './group.entity';

/**
 * A one-use code that lets its holder join the family.
 *
 * Single use and a short life on purpose: a code that people paste into a chat
 * is out of the sender's hands the moment it is sent, so it stops working as
 * soon as somebody joins with it and expires after a week either way. A family
 * that is already full cannot be joined even with a valid code — the limit is
 * checked on the way in, not when the code is written.
 */
@Entity('group_invites')
@Index('UQ_group_invites_code', ['code'], { unique: true })
export class GroupInvite {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  groupId: number;

  @Column({ length: 12 })
  code: string;

  @Column({ type: 'integer' })
  createdByUserId: number;

  @Column({ type: 'timestamp', name: 'expiresAt' })
  expiresAt: Date;

  @Column({ type: 'timestamp', name: 'acceptedAt', nullable: true })
  acceptedAt: Date | null;

  @Column({ type: 'integer', nullable: true })
  acceptedByUserId: number | null;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'groupId' })
  group?: Group;
}
