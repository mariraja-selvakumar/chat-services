import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { UsersService } from '../users/users.service';
import { ChatMembersService } from './chat-members.service';
import { Chat } from './entities/chat.entity';

type Role = 'admin' | 'member';

describe('ChatMembersService', () => {
  const manager = {
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    existsBy: jest.fn(),
    countBy: jest.fn(),
    query: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const dataSource = { transaction: jest.fn() };
  const users = { findPublic: jest.fn() };
  const now = new Date('2026-05-05T05:05:05.000Z');
  let members: Record<string, Role>;
  let chatType: 'group' | 'direct';
  let nextInLine: { userId: string } | null;
  let service: ChatMembersService;

  beforeEach(async () => {
    jest.resetAllMocks();
    members = { admin: 'admin', member: 'member' };
    chatType = 'group';
    nextInLine = { userId: 'member' };

    dataSource.transaction.mockImplementation(
      (_level: string, work: (m: typeof manager) => unknown) => work(manager),
    );
    manager.findOne.mockImplementation((entity: unknown) =>
      Promise.resolve(entity === Chat ? { type: chatType } : nextInLine),
    );
    manager.findOneBy.mockImplementation(
      (_entity: unknown, { userId }: { userId: string }) =>
        Promise.resolve(
          members[userId] ? { userId, role: members[userId] } : null,
        ),
    );
    manager.existsBy.mockResolvedValue(false);
    manager.countBy.mockResolvedValue(2);
    manager.query.mockResolvedValue([{ now }]);
    users.findPublic.mockResolvedValue({ id: 'new', displayName: 'New' });

    const moduleRef = await Test.createTestingModule({
      providers: [
        ChatMembersService,
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: UsersService, useValue: users },
      ],
    }).compile();
    service = moduleRef.get(ChatMembersService);
  });

  const add = (caller: string) => service.add('chat', caller, 'new');
  const remove = (caller: string, userId: string) =>
    service.remove('chat', caller, userId);

  it('locks the chat row before changing anything', async () => {
    await add('admin');

    expect(manager.findOne).toHaveBeenCalledWith(Chat, {
      where: { id: 'chat' },
      lock: { mode: 'pessimistic_write' },
    });
  });

  it('adds a member whose history starts now', async () => {
    await expect(add('admin')).resolves.toEqual({
      userId: 'new',
      displayName: 'New',
      role: 'member',
      joinedAt: now.toISOString(),
    });
    expect(manager.insert).toHaveBeenCalledWith(expect.anything(), {
      chatId: 'chat',
      userId: 'new',
      role: 'member',
      joinedAt: now,
      historyFrom: now,
    });
  });

  it.each([
    ['a caller who is not the admin', ForbiddenException, () => 'member'],
    ['a caller no longer in the chat', NotFoundException, () => 'gone'],
  ])('refuses to add for %s', async (_case, error, caller) => {
    await expect(add(caller())).rejects.toThrow(error);
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it.each([
    [
      'an unknown user',
      NotFoundException,
      () => users.findPublic.mockResolvedValue(null),
    ],
    [
      'an existing member',
      ConflictException,
      () => manager.existsBy.mockResolvedValue(true),
    ],
    [
      'a full group',
      ConflictException,
      () => manager.countBy.mockResolvedValue(100),
    ],
  ])('refuses to add %s', async (_case, error, arrange) => {
    arrange();

    await expect(add('admin')).rejects.toThrow(error);
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('fills the hundredth place', async () => {
    manager.countBy.mockResolvedValue(99);

    await expect(add('admin')).resolves.toBeDefined();
  });

  it.each(['add', 'remove'])('refuses to %s in a direct chat', async (act) => {
    chatType = 'direct';

    const result = act === 'add' ? add('member') : remove('member', 'member');
    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('lets the admin remove someone', async () => {
    await remove('admin', 'member');

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), {
      chatId: 'chat',
      userId: 'member',
    });
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('lets a member leave', async () => {
    await remove('member', 'member');

    expect(manager.delete).toHaveBeenCalled();
  });

  it('refuses a member removing someone else, existing or not', async () => {
    await expect(remove('member', 'admin')).rejects.toThrow(ForbiddenException);
    await expect(remove('member', 'gone')).rejects.toThrow(ForbiddenException);
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('answers 404 for a target who is not a member', async () => {
    await expect(remove('admin', 'gone')).rejects.toThrow(NotFoundException);
  });

  it('promotes the longest-standing member when the admin leaves', async () => {
    await remove('admin', 'admin');

    expect(manager.findOne).toHaveBeenLastCalledWith(expect.anything(), {
      where: { chatId: 'chat' },
      order: { joinedAt: 'ASC', userId: 'ASC' },
    });
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { chatId: 'chat', userId: 'member' },
      { role: 'admin' },
    );
  });

  it('promotes nobody when the last member leaves', async () => {
    nextInLine = null;

    await remove('admin', 'admin');

    expect(manager.update).not.toHaveBeenCalled();
  });
});
