import { ForbiddenException } from '@nestjs/common';

import type { ChatsService } from '../chats/chats.service';
import { UserChatsService } from './user-chats.service';

describe('UserChatsService', () => {
  const listForUser = jest.fn();
  const service = new UserChatsService({
    listForUser,
  } as unknown as ChatsService);

  beforeEach(() => listForUser.mockReset());

  it("refuses another user's list without reading it", async () => {
    await expect(service.list('me', 'someone-else')).rejects.toThrow(
      ForbiddenException,
    );
    expect(listForUser).not.toHaveBeenCalled();
  });

  it('puts the most recently joined first, with no message data', async () => {
    const entry = (id: string, joined: string) => ({
      chat: { id },
      joinedAt: new Date(joined),
    });
    listForUser.mockResolvedValue([
      entry('b', '2026-01-01'),
      entry('c', '2026-03-01'),
      entry('a', '2026-01-01'),
    ]);

    const { items } = await service.list('me', 'me');

    expect(items.map((item) => item.id)).toEqual(['c', 'a', 'b']);
    expect(items[0]).toEqual({
      id: 'c',
      lastMessage: null,
      participantLastSeenAt: null,
    });
  });
});
