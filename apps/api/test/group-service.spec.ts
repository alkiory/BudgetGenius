import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { DataSource, QueryFailedError } from 'typeorm';
import {
  GROUP_MEMBER_LIMIT,
  GroupService,
} from '@application/group/group.service';
import { GroupEventsService } from '@application/group/group-events.service';
import { MediaService } from '@application/superadmin/media.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import { Group } from '@domain/group/group.entity';
import { GroupInvite } from '@domain/group/group-invite.entity';
import { GroupMember } from '@domain/group/group-member.entity';

const USER_ID = 7;

/** The subset of EntityManager the service uses, with sensible defaults. */
function buildManager() {
  return {
    create: (_entity: unknown, data: object) => ({ ...data }),
    save: jest.fn(async (value: Record<string, unknown>) => ({
      id: 42,
      ...value,
    })),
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
    save: jest.fn(async (value: Record<string, unknown>) => ({
      id: 3,
      ...value,
    })),
  };
  const events = { publish: jest.fn(), stream: jest.fn() };
  const media = { saveImage: jest.fn() };
  const settings = {
    getCurrencyForUser: jest.fn().mockResolvedValue('EUR'),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      GroupService,
      { provide: getRepositoryToken(Group), useValue: groups },
      { provide: getRepositoryToken(GroupMember), useValue: members },
      { provide: getRepositoryToken(GroupInvite), useValue: invites },
      {
        provide: DataSource,
        useValue: {
          transaction: (run: (m: unknown) => unknown) => run(manager),
        },
      },
      { provide: GroupEventsService, useValue: events },
      // Image storage validates and writes the file; the photo tests only
      // assert that the saved path is what reaches the group row.
      { provide: MediaService, useValue: media },
      { provide: UserSettingsService, useValue: settings },
    ],
  }).compile();

  return {
    service: moduleRef.get(GroupService),
    members,
    groups,
    invites,
    manager,
    events,
    media,
    settings,
  };
}

/** One member row as `getMine` reads it after a successful write. */
const membershipRow = (
  role: 'owner' | 'member',
  userId = USER_ID,
  sharing = { transactions: false, budgets: false },
) => ({
  userId,
  role,
  joinedAt: new Date('2026-12-02T10:00:00.000Z'),
  user: { name: role === 'owner' ? 'Ana' : 'Luis', imageUrl: null },
  sharesTransactions: sharing.transactions,
  sharesBudgets: sharing.budgets,
});

/** The usual happy path for `accept`: a valid code with room in the family. */
async function joinedByInvite() {
  const ctx = await setup();
  ctx.members.findOne
    .mockResolvedValueOnce(null) // the "already in a family" check
    .mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'member' }); // getMine
  ctx.manager.findOne.mockResolvedValue({
    id: 3,
    groupId: 42,
    acceptedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
  });
  ctx.manager.count.mockResolvedValue(1);
  ctx.groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: 5 });
  ctx.members.find.mockResolvedValue([membershipRow('member')]);
  return ctx;
}

describe('GroupService', () => {
  it('creates the family with the caller as owner', async () => {
    const { service, members, groups, manager } = await setup();
    members.findOne
      .mockResolvedValueOnce(null) // the "already in a family" check
      .mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'owner' }); // getMine
    groups.findOne.mockResolvedValue({
      id: 42,
      name: 'Casa',
      ownerId: USER_ID,
    });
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
    members.find.mockResolvedValue([
      membershipRow('owner', 1),
      membershipRow('member'),
    ]);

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
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'member',
    });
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

  it('reports the owner currency for the join warning', async () => {
    const { service, members, groups, settings } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'member',
    });
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: 5 });
    members.find.mockResolvedValue([
      { id: 1, ...membershipRow('owner', 5) },
      { id: 2, ...membershipRow('member', USER_ID) },
    ]);
    settings.getCurrencyForUser.mockResolvedValue('COP');

    const view = await service.getMine(USER_ID);

    expect(view.ownerCurrency).toBe('COP');
    expect(settings.getCurrencyForUser).toHaveBeenCalledWith(5);
  });

  it('removes an empty family instead of leaving an ownerless row', async () => {
    const { service, members, groups } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'owner',
    });
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: 99 });
    members.find.mockResolvedValue([]);

    await expect(service.getMine(USER_ID)).resolves.toBeNull();
    expect(groups.delete).toHaveBeenCalledWith({ id: 42 });
  });

  it('shares nothing when an invitation is accepted without choices', async () => {
    const { service, manager } = await joinedByInvite();

    await service.accept(USER_ID, 'ABCDE23456');

    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        sharesTransactions: false,
        sharesBudgets: false,
      }),
    );
  });

  it('stores the choices answered on the way in', async () => {
    const { service, manager } = await joinedByInvite();

    await service.accept(USER_ID, 'abcde23456', {
      transactions: true,
      budgets: false,
    });

    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        sharesTransactions: true,
        sharesBudgets: false,
      }),
    );
  });

  it('reports what each member shares', async () => {
    const { service, members, groups } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'member',
    });
    groups.findOne.mockResolvedValue({ id: 42, name: 'Casa', ownerId: 5 });
    members.find.mockResolvedValue([
      membershipRow('owner', 5, { transactions: true, budgets: true }),
      membershipRow('member'),
    ]);

    const view = await service.getMine(USER_ID);

    expect(view.members.map((member) => member.sharing)).toEqual([
      { transactions: true, budgets: true },
      { transactions: false, budgets: false },
    ]);
  });

  it('flips one choice on the caller row only', async () => {
    const { service, members } = await setup();
    members.findOne.mockResolvedValue({
      id: 9,
      userId: USER_ID,
      groupId: 42,
      role: 'member',
      sharesTransactions: false,
      sharesBudgets: true,
    });

    const sharing = await service.updateSharing(USER_ID, {
      transactions: true,
    });

    expect(members.update).toHaveBeenCalledWith(
      { id: 9 },
      { sharesTransactions: true },
    );
    expect(sharing).toEqual({ transactions: true, budgets: true });
  });

  it('reads the current answer when no choice is sent', async () => {
    const { service, members } = await setup();
    members.findOne.mockResolvedValue({
      id: 9,
      userId: USER_ID,
      groupId: 42,
      role: 'member',
      sharesTransactions: true,
      sharesBudgets: false,
    });

    await expect(service.updateSharing(USER_ID, {})).resolves.toEqual({
      transactions: true,
      budgets: false,
    });
    expect(members.update).not.toHaveBeenCalled();
  });

  it('refuses sharing choices from someone without a family', async () => {
    const { service, members } = await setup();
    members.findOne.mockResolvedValue(null);

    await expect(
      service.updateSharing(USER_ID, { budgets: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("shows the family photo and each member's own photo", async () => {
    const { service, members, groups } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'owner',
    });
    groups.findOne.mockResolvedValue({
      id: 42,
      name: 'Casa',
      ownerId: USER_ID,
      imageUrl: '/api/media/team.png',
    });
    members.find.mockResolvedValue([
      {
        ...membershipRow('owner'),
        user: { name: 'Ana', imageUrl: '/api/media/ana.png' },
      },
      { ...membershipRow('member', 5), user: { name: 'Luis', imageUrl: null } },
    ]);

    const view = await service.getMine(USER_ID);

    expect(view.imageUrl).toBe('/api/media/team.png');
    expect(view.members.map((member) => member.imageUrl)).toEqual([
      '/api/media/ana.png',
      null,
    ]);
  });

  it('lets the owner change the family photo and tells the family', async () => {
    const { service, members, groups, events, media } = await setup();
    members.findOne
      .mockResolvedValueOnce({ userId: USER_ID, groupId: 42, role: 'owner' })
      .mockResolvedValue({ userId: USER_ID, groupId: 42, role: 'owner' });
    media.saveImage.mockReturnValue({ url: '/api/media/team.png' });
    groups.findOne.mockResolvedValue({
      id: 42,
      name: 'Casa',
      ownerId: USER_ID,
      imageUrl: '/api/media/team.png',
    });
    members.find.mockResolvedValue([membershipRow('owner')]);

    const view = await service.setImage(USER_ID, 'data:image/png;base64,AAAA');

    expect(media.saveImage).toHaveBeenCalledWith('data:image/png;base64,AAAA');
    expect(groups.update).toHaveBeenCalledWith(
      { id: 42 },
      { imageUrl: '/api/media/team.png' },
    );
    expect(events.publish).toHaveBeenCalledWith(42);
    expect(view.imageUrl).toBe('/api/media/team.png');
  });

  it('refuses the family photo from a member who is not the owner', async () => {
    const { service, members, groups, media } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'member',
    });

    await expect(
      service.setImage(USER_ID, 'data:image/png;base64,AAAA'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(media.saveImage).not.toHaveBeenCalled();
    expect(groups.update).not.toHaveBeenCalled();
  });

  it('refuses a family photo from someone without a family', async () => {
    const { service, members, media } = await setup();
    members.findOne.mockResolvedValue(null);

    await expect(
      service.setImage(USER_ID, 'data:image/png;base64,AAAA'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(media.saveImage).not.toHaveBeenCalled();
  });

  it('lets the owner remove another member and notifies the family', async () => {
    const { service, members, groups, events } = await setup();
    members.findOne
      .mockResolvedValueOnce({
        id: 1,
        userId: USER_ID,
        groupId: 42,
        role: 'owner',
      })
      .mockResolvedValueOnce({ id: 2, userId: 5, groupId: 42, role: 'member' })
      .mockResolvedValueOnce({
        id: 1,
        userId: USER_ID,
        groupId: 42,
        role: 'owner',
      });
    groups.findOne.mockResolvedValue({
      id: 42,
      name: 'Casa',
      ownerId: USER_ID,
    });
    members.find.mockResolvedValue([membershipRow('owner')]);

    const view = await service.removeMember(USER_ID, 5);

    expect(members.delete).toHaveBeenCalledWith({ id: 2 });
    expect(events.publish).toHaveBeenCalledWith(42);
    expect(view.role).toBe('owner');
    expect(view.members).toHaveLength(1);
  });

  it('refuses removal by a member who is not the owner', async () => {
    const { service, members } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'member',
    });

    await expect(service.removeMember(USER_ID, 5)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(members.delete).not.toHaveBeenCalled();
  });

  it('refuses to remove the owner through the member route', async () => {
    const { service, members } = await setup();
    members.findOne.mockResolvedValue({
      userId: USER_ID,
      groupId: 42,
      role: 'owner',
    });

    await expect(service.removeMember(USER_ID, USER_ID)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(members.delete).not.toHaveBeenCalled();
  });

  it('refuses to remove somebody from another family', async () => {
    const { service, members } = await setup();
    members.findOne
      .mockResolvedValueOnce({ userId: USER_ID, groupId: 42, role: 'owner' })
      .mockResolvedValueOnce(null);

    await expect(service.removeMember(USER_ID, 5)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(members.delete).not.toHaveBeenCalled();
  });

  it('never removes the owner membership of the family', async () => {
    const { service, members } = await setup();
    members.findOne
      .mockResolvedValueOnce({ userId: USER_ID, groupId: 42, role: 'owner' })
      .mockResolvedValueOnce({ userId: 5, groupId: 42, role: 'owner' });

    await expect(service.removeMember(USER_ID, 5)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(members.delete).not.toHaveBeenCalled();
  });
});
