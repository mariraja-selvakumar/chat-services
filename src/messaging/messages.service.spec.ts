import { BadRequestException } from '@nestjs/common';

import { MessageStore } from './message.store';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  const store = { create: jest.fn(), list: jest.fn(), lastMessages: jest.fn() };
  const service = new MessagesService(store as unknown as MessageStore);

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

    await expect(
      service.list(membership, { limit: 10, before: 'cursor' }),
    ).resolves.toEqual({
      items: [response],
      nextCursor: 'next',
      lastSeen: [],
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
});
