import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { GroupMember } from './group-member.entity';

/**
 * A family: the unit that shares money. Membership lives in its own table so
 * somebody can leave without touching the group, and so a member can carry
 * their own sharing choices later (3.2).
 */
@Entity('groups')
export class Group {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 60 })
  name: string;

  /**
   * Duplicated from the `owner` membership row on purpose: the owner is read
   * on almost every group query, and following the membership to find it would
   * turn a family read into two.
   */
  @Column({ type: 'integer' })
  ownerId: number;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;

  @OneToMany(() => GroupMember, (member) => member.group)
  members: GroupMember[];
}
