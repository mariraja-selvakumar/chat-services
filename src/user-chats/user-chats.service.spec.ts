import { ForbiddenException } from '@nestjs/common';

import type { ChatsService } from '../chats/chats.service';
import type { LastSeenService } from '../messaging/last-seen.service';
import type { MessagesService } from '../messaging/messages.service';
import { UserChatsService } from './user-chats.service';

describe('UserChatsService', () => {
  const listForUser = jest.fn();
  const lastMessages = jest.fn();
  const byChat = jest.fn();
  const service = new UserChatsService(
    { listForUser } as unknown as ChatsService,
    { lastMessages } as unknown as MessagesService,
    { byChat } as unknown as LastSeenService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    lastMessages.mockResolvedValue(new Map());
    byChat.mockResolvedValue(new Map());
  });

  const entry = (id: string, joined: string, historyFrom?: string) => ({
    chat: { id },
    joinedAt: new Date(joined),
    historyFrom: historyFrom ? new Date(historyFrom) : null,
  });
  const message = (createdAt: string) => ({
    id: 'm',
    senderId: 's',
    preview: 'hi',
    createdAt: new Date(createdAt),
  });

  it("refuses another user's list without reading it", async () => {
    await expect(service.list('me', 'someone-else')).rejects.toThrow(
      ForbiddenException,
    );
    expect(listForUser).not.toHaveBeenCalled();
    expect(lastMessages).not.toHaveBeenCalled();
  });

  it('reads all chats in one batch', async () => {
    listForUser.mockResolvedValue([
      entry('a', '2026-01-01'),
      entry('b', '2026-01-01'),
    ]);

    await service.list('me', 'me');

    expect(lastMessages).toHaveBeenCalledTimes(1);
    expect(lastMessages).toHaveBeenCalledWith(['a', 'b']);
  });

  it('orders by the latest message, otherwise by when joined', async () => {
    listForUser.mockResolvedValue([
      entry('quiet-old', '2026-01-01'),
      entry('active', '2026-01-02'),
      entry('quiet-new', '2026-03-01'),
      entry('twin', '2026-01-01'),
    ]);
    lastMessages.mockResolvedValue(
      new Map([['active', message('2026-04-01')]]),
    );

    const { items } = await service.list('me', 'me');

    expect(items.map((item) => item.id)).toEqual([
      'active',
      'quiet-new',
      'quiet-old',
      'twin',
    ]);
    expect(items[0].lastMessage).toEqual({
      id: 'm',
      senderId: 's',
      preview: 'hi',
      createdAt: '2026-04-01T00:00:00.000Z',
    });
    expect(items[1]).toMatchObject({
      lastMessage: null,
      participantLastSeenAt: null,
    });
  });

  it.each([
    ['before', '2026-01-31', false],
    ['at', '2026-02-01', true],
    ['after', '2026-02-02', true],
  ])(
    'treats a message from %s the history start accordingly',
    async (_case, sentAt, visible) => {
      listForUser.mockResolvedValue([
        entry('a', '2026-02-01', '2026-02-01'),
        entry('b', '2026-01-15'),
      ]);
      lastMessages.mockResolvedValue(new Map([['a', message(sentAt)]]));

      const { items } = await service.list('me', 'me');

      const a = items.find((item) => item.id === 'a');
      expect(a?.lastMessage !== null).toBe(visible);
    },
  );

  it("shows the participant's last seen, in one batch read", async () => {
    const direct = (id: string, participantId: string | null) => ({
      chat: {
        id,
        participant: participantId && { id: participantId },
      },
      joinedAt: new Date('2026-01-01'),
      historyFrom: null,
    });
    listForUser.mockResolvedValue([
      direct('seen', 'x'),
      direct('unseen', 'y'),
      direct('group', null),
    ]);
    byChat.mockResolvedValue(new Map([['seen', new Date('2026-05-05')]]));

    const { items } = await service.list('me', 'me');

    expect(byChat).toHaveBeenCalledTimes(1);
    expect(byChat).toHaveBeenCalledWith([
      { chatId: 'seen', userId: 'x' },
      { chatId: 'unseen', userId: 'y' },
    ]);
    expect(
      Object.fromEntries(
        items.map((item) => [item.id, item.participantLastSeenAt]),
      ),
    ).toEqual({
      seen: '2026-05-05T00:00:00.000Z',
      unseen: null,
      group: null,
    });
  });
});
