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
   *
   * Nullable, and `ON DELETE SET NULL` in the migration, because the owner is
   * an account like any other: deleting it must cost the family its owner, not
   * its existence. The service hands the role to the earliest remaining member
   * the next time the family is read.
   */
  @Column({ type: 'integer', nullable: true })
  ownerId: number | null;

  /**
   * The family photo, stored as the path `MediaService` generated (never a
   * caller-chosen URL). Nullable: a family without one renders the initials
   * of its name, exactly like an account without an avatar.
   */
  @Column({ type: 'varchar', length: 300, nullable: true })
  imageUrl: string | null;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;

  @OneToMany(() => GroupMember, (member) => member.group)
  members: GroupMember[];
}
