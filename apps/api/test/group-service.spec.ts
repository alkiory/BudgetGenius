import { ConflictException, GoneException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { DataSource, QueryFailedError } from 'typeorm';
import {
  GROUP_MEMBER_LIMIT,
  GroupService,
} from '@application/group/group.service';
import { Group } from '@domain/group/group.entity';
import { GroupInvite } from '@domain/group/group-invite.entity';
import { GroupMember } from '@domain/group/group-member.entity';

const USER_ID = 7;

/** The subset of EntityManager the service uses, with sensible defaults. */
function buildManager() {
  return {
    create: (_entity: unknown, data: object) => ({ ...data }),
    save: jest.fn(async (value: Record<string, unknown>) => ({ id: 42, ...value })),
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    delete: jest.fn(),
    update: jest.fn(),
  };
}

async function setup() {
  const manager = buildManager();
  const members = {
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const groups = {
    findOne: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const invites = {
    create: (value: unknown) => value,
    save: jest.fn(async (value: Record<string, unknown>) => ({ id: 3, ...value })),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      GroupService,
      { provide: getRepositoryToken(Group), useValue: groups },
      { provide: getRepositoryToken(GroupMember), useValue: members },
      { provide: getRepositoryToken(GroupInvite), useValue: invites },
      {
        provide: DataSource,
        useValue: { transaction: (run: (m: unknown) => unknown) => run(manager) },
      },
    ],
  }).compile();

  return { service: moduleRef.get(GroupService), members, groups, invites, manager };
}

/** One member row as `getMine` reads it after a successful write. */
const membershipRow = (role: 'owner' | 'member', userId = USER_ID) => ({
  userId,
  role,
  joinedAt: new Date('2026-12-02T10:00:00.000Z'),
  user: { name: role === 'owner' ? 'Ana' : 'Luis' },
});

describe('GroupService', () => {
  it('creates the family with the caller as owner', async () => {
    const { service, members, groups, manager } = await setup();
    members.findOne
      .mockResolvedValueOnce(null) // the "already in a family" check
      .mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'owner' }); // getMine
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: USER_ID });
    members.find.mockResolvedValue([membershipRow('owner')]);

    const view = await service.create(USER_ID, '  Casa  ');

    expect(manager.save).toHaveBeenCalledTimes(2);
    expect(view).toMatchObject({
      id: 42,
      name: 'Casa',
      ownerId: USER_ID,
      role: 'owner',
      seatsLeft: GROUP_MEMBER_LIMIT - 1,
    });
    expect(view.members).toHaveLength(1);
  });

  it('refuses to create a family when the account already has one', async () => {
    const { service, members, manager } = await setup();
    members.findOne.mockResolvedValue({ userId: USER_ID, groupId: 1 });

    await expect(service.create(USER_ID, 'Casa')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('refuses an invitation when the family is already full', async () => {
    const { service, members } = await setup();
    members.findOne.mockResolvedValue({ userId: USER_ID, groupId: 42 });
    members.count.mockResolvedValue(GROUP_MEMBER_LIMIT);

    await expect(service.createInvite(USER_ID)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('issues a one-use code when there is room', async () => {
    const { service, members, invites } = await setup();
    members.findOne.mockResolvedValue({ userId: USER_ID, groupId: 42 });
    members.count.mockResolvedValue(1);

    const { code, expiresAt } = await service.createInvite(USER_ID);

    expect(code).toMatch(/^[A-Z0-9]{10}$/);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(invites.save).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 42, acceptedAt: null }),
    );
  });

  it('rejects an invitation code that was already used', async () => {
    const { service, members, manager } = await setup();
    members.findOne.mockResolvedValue(null);
    manager.findOne.mockResolvedValue({
      id: 3,
      groupId: 42,
      acceptedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.accept(USER_ID, 'ABCDE23456')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rejects an invitation code that has expired', async () => {
    const { service, members, manager } = await setup();
    members.findOne.mockResolvedValue(null);
    manager.findOne.mockResolvedValue({
      id: 3,
      groupId: 42,
      acceptedAt: null,
      expiresAt: new Date(Date.now() - 1_000),
    });

    await expect(service.accept(USER_ID, 'ABCDE23456')).rejects.toBeInstanceOf(
      GoneException,
    );
  });

  it('refuses the fourth person even with a valid code', async () => {
    const { service, members, manager } = await setup();
    members.findOne.mockResolvedValue(null);
    manager.findOne.mockResolvedValue({
      id: 3,
      groupId: 42,
      acceptedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    manager.count.mockResolvedValue(GROUP_MEMBER_LIMIT);

    await expect(service.accept(USER_ID, 'abcde23456')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('joins with a valid code and marks it used', async () => {
    const { service, members, groups, manager } = await setup();
    members.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'member' });
    manager.findOne.mockResolvedValue({
      id: 3,
      groupId: 42,
      acceptedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    manager.count.mockResolvedValue(1);
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: 1 });
    members.find.mockResolvedValue([membershipRow('owner', 1), membershipRow('member')]);

    const view = await service.accept(USER_ID, 'abcde23456');

    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 42, userId: USER_ID, role: 'member' }),
    );
    expect(manager.update).toHaveBeenCalledWith(
      GroupInvite,
      3,
      expect.objectContaining({ acceptedByUserId: USER_ID }),
    );
    expect(view.role).toBe('member');
    expect(view.seatsLeft).toBe(GROUP_MEMBER_LIMIT - 2);
  });

  it('rejects a malformed code without touching the database', async () => {
    const { service, manager } = await setup();

    await expect(service.accept(USER_ID, 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(manager.findOne).not.toHaveBeenCalled();
  });

  it('answers 409 when a create loses the race on the unique index', async () => {
    const { service, members, manager } = await setup();
    members.findOne.mockResolvedValue(null);
    // Both requests passed the check; the second one hits `UQ_group_members_user`.
    manager.save.mockRejectedValueOnce(
      new QueryFailedError('INSERT', [], { code: '23505' } as never),
    );

    await expect(service.create(USER_ID, 'Casa')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('answers 409 when a join loses the race on the unique index', async () => {
    const { service, members, manager } = await setup();
    members.findOne.mockResolvedValue(null);
    manager.findOne.mockResolvedValue({
      id: 3,
      groupId: 42,
      acceptedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    manager.count.mockResolvedValue(1);
    manager.save.mockRejectedValueOnce(
      new QueryFailedError('INSERT', [], { code: '23505' } as never),
    );

    await expect(service.accept(USER_ID, 'ABCDE23456')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('lets the earliest member inherit when the owner account is gone', async () => {
    const { service, members, groups } = await setup();
    members.findOne.mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'member' });
    // `ownerId` is null because the owner's account was deleted; the foreign
    // key is ON DELETE SET NULL, so the family itself survives.
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: null });
    members.find.mockResolvedValue([
      { id: 1, ...membershipRow('member', 5) },
      { id: 2, ...membershipRow('member', USER_ID) },
    ]);

    const view = await service.getMine(USER_ID);

    expect(members.update).toHaveBeenCalledWith({ id: 1 }, { role: 'owner' });
    expect(groups.update).toHaveBeenCalledWith({ id: 42 }, { ownerId: 5 });
    expect(view.ownerId).toBe(5);
    expect(view.seatsLeft).toBe(GROUP_MEMBER_LIMIT - 2);
  });

  it('removes an empty family instead of leaving an ownerless row', async () => {
    const { service, members, groups } = await setup();
    members.findOne.mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'owner' });
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: 99 });
    members.find.mockResolvedValue([]);

    await expect(service.getMine(USER_ID)).resolves.toBeNull();
    expect(groups.delete).toHaveBeenCalledWith({ id: 42 });
  });
});
