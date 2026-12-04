import { BadRequestException, NotFoundException } from '@nestjs/common';

import type { LastSeenService } from './last-seen.service';
import { MessageStore } from './message.store';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  const store = {
    create: jest.fn(),
    list: jest.fn(),
    lastMessages: jest.fn(),
    markRead: jest.fn(),
  };
  const lastSeen = { ofMembers: jest.fn() };
  const service = new MessagesService(
    store as unknown as MessageStore,
    lastSeen as unknown as LastSeenService,
  );

  beforeEach(() => jest.resetAllMocks());

  const historyFrom = new Date('2026-02-01T00:00:00.000Z');
  const membership = {
    chatId: 'chat',
    userId: 'me',
    role: 'member' as const,
    historyFrom,
  };
  const stored = {
    id: 'message',
    chatId: 'chat',
    senderId: 'me',
    content: 'hello',
    createdAt: new Date('2026-03-01T10:00:00.123Z'),
    readBy: { other: new Date('2026-03-01T10:05:00.000Z') },
  };
  const response = {
    ...stored,
    createdAt: '2026-03-01T10:00:00.123Z',
    readBy: { other: '2026-03-01T10:05:00.000Z' },
  };

  it('sends as the caller, to the chat that was authorised', async () => {
    store.create.mockResolvedValue(stored);

    await expect(
      service.send(membership, { content: 'hello' }),
    ).resolves.toEqual(response);
    expect(store.create).toHaveBeenCalledWith('chat', 'me', 'hello');
  });

  it("limits a page to what the member's history allows", async () => {
    store.list.mockResolvedValue({ messages: [stored], nextCursor: 'next' });
    const seen = [{ userId: 'other', lastSeenAt: '2026-03-01T10:06:00.000Z' }];
    lastSeen.ofMembers.mockResolvedValue(seen);

    await expect(
      service.list(membership, { limit: 10, before: 'cursor' }),
    ).resolves.toEqual({
      items: [response],
      nextCursor: 'next',
      lastSeen: seen,
    });
    expect(store.list).toHaveBeenCalledWith('chat', {
      limit: 10,
      before: 'cursor',
      visibleFrom: historyFrom,
    });
  });

  it('rejects a cursor the store cannot use', async () => {
    store.list.mockResolvedValue(null);

    await expect(
      service.list(membership, { limit: 10, before: 'cursor' }),
    ).rejects.toThrow(BadRequestException);
  });

  describe('markRead', () => {
    const readAt = new Date('2026-03-01T10:05:00.000Z');

    it('records the caller as the reader, within their history', async () => {
      store.markRead.mockResolvedValue({ status: 'read', readAt });

      await expect(service.markRead(membership, 'message')).resolves.toEqual({
        messageId: 'message',
        userId: 'me',
        readAt: readAt.toISOString(),
      });
      expect(store.markRead).toHaveBeenCalledWith({
        chatId: 'chat',
        messageId: 'message',
        readerId: 'me',
        visibleFrom: historyFrom,
      });
    });

    it.each([
      ['not-found', NotFoundException],
      ['own-message', BadRequestException],
    ])('turns %s into an error', async (status, error) => {
      store.markRead.mockResolvedValue({ status });

      await expect(service.markRead(membership, 'message')).rejects.toThrow(
        error,
      );
    });
  });
});
