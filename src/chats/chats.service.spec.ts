import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';

import { UsersService } from '../users/users.service';
import { ChatsService } from './chats.service';

const me = 'bbbbbbbb-0000-4000-8000-000000000000';
const other = 'aaaaaaaa-0000-4000-8000-000000000000';

const row = {
  id: 'chat-1',
  type: 'direct',
  name: null,
  created_at: new Date('2026-01-01T00:00:00Z'),
  joined_at: new Date('2026-01-01T00:00:00Z'),
  member_count: 2,
  participant_id: other,
  participant_name: 'Other',
};

describe('ChatsService', () => {
  const chats = { findOneBy: jest.fn(), findOneByOrFail: jest.fn() };
  const manager = { save: jest.fn(), insert: jest.fn() };
  const dataSource = {
    getRepository: () => chats,
    query: jest.fn(),
    transaction: jest.fn(),
  };
  const users = { findPublic: jest.fn(), allExist: jest.fn() };
  let service: ChatsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    dataSource.query.mockResolvedValue([row]);
    dataSource.transaction.mockImplementation(
      (work: (m: typeof manager) => unknown) => work(manager),
    );
    manager.save.mockResolvedValue({ id: 'chat-1' });
    users.findPublic.mockResolvedValue({ id: other, displayName: 'Other' });
    users.allExist.mockResolvedValue(true);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ChatsService,
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: UsersService, useValue: users },
      ],
    }).compile();
    service = moduleRef.get(ChatsService);
  });

  const direct = (participantId: string) =>
    service.create(me, { type: 'direct', participantId });
  const group = (participantIds: string[]) =>
    service.create(me, { type: 'group', name: 'Team', participantIds });

  const insertedMembers = () =>
    (manager.insert.mock.calls[0] as [unknown, object[]])[1];

  describe('direct chats', () => {
    it('creates one with a sorted key and both members', async () => {
      await expect(direct(other)).resolves.toMatchObject({
        created: true,
        chat: { id: 'chat-1', participant: { id: other } },
      });

      expect(manager.save).toHaveBeenCalledWith(expect.anything(), {
        type: 'direct',
        directKey: `${other}:${me}`,
        createdById: me,
      });
      expect(insertedMembers()).toEqual([
        { chatId: 'chat-1', userId: me, role: 'member' },
        { chatId: 'chat-1', userId: other, role: 'member' },
      ]);
    });

    it('creates a self chat with a single member', async () => {
      await direct(me);

      expect(insertedMembers()).toHaveLength(1);
    });

    it('returns the existing chat', async () => {
      chats.findOneBy.mockResolvedValue({ id: 'chat-1' });

      await expect(direct(other)).resolves.toMatchObject({ created: false });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('returns the chat a concurrent request created', async () => {
      dataSource.transaction.mockRejectedValue(
        new QueryFailedError(
          'INSERT',
          [],
          Object.assign(new Error('duplicate'), {
            code: '23505',
            constraint: 'uq_chats_direct_key',
          }),
        ),
      );
      chats.findOneByOrFail.mockResolvedValue({ id: 'chat-1' });

      await expect(direct(other)).resolves.toMatchObject({ created: false });
    });

    it('passes on any other failure', async () => {
      dataSource.transaction.mockRejectedValue(new Error('down'));

      await expect(direct(other)).rejects.toThrow('down');
    });

    it('creates nothing for an unknown participant', async () => {
      users.findPublic.mockResolvedValue(null);

      await expect(direct(other)).rejects.toThrow(NotFoundException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('groups', () => {
    it('makes the creator the only admin', async () => {
      await expect(group([other])).resolves.toMatchObject({ created: true });

      expect(insertedMembers()).toEqual([
        { chatId: 'chat-1', userId: me, role: 'admin' },
        { chatId: 'chat-1', userId: other, role: 'member' },
      ]);
    });

    it('rejects the creator in the participant list', async () => {
      await expect(group([other, me])).rejects.toThrow(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('creates nothing if a participant is unknown', async () => {
      users.allExist.mockResolvedValue(false);

      await expect(group([other])).rejects.toThrow(NotFoundException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });
});
