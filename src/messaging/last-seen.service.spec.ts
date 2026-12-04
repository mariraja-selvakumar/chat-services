import type { ChatsService } from '../chats/chats.service';
import { LastSeenService } from './last-seen.service';
import type { LastSeenStore } from './last-seen.store';

describe('LastSeenService', () => {
  const store = { touch: jest.fn(), find: jest.fn() };
  const chats = { memberIds: jest.fn() };
  const service = new LastSeenService(
    store as unknown as LastSeenStore,
    chats as unknown as ChatsService,
  );
  const at = new Date('2026-03-01T10:00:00.000Z');

  beforeEach(() => jest.resetAllMocks());

  it("updates only the caller's own value", async () => {
    store.touch.mockResolvedValue(at);

    await expect(
      service.touch({
        chatId: 'chat',
        userId: 'me',
        role: 'member',
        historyFrom: null,
      }),
    ).resolves.toEqual({
      chatId: 'chat',
      userId: 'me',
      lastSeenAt: at.toISOString(),
    });
    expect(store.touch).toHaveBeenCalledWith('chat', 'me');
  });

  it('asks only about current members', async () => {
    chats.memberIds.mockResolvedValue(['a', 'b']);
    store.find.mockResolvedValue([
      { chatId: 'chat', userId: 'b', lastSeenAt: at },
    ]);

    await expect(service.ofMembers('chat')).resolves.toEqual([
      { userId: 'b', lastSeenAt: at.toISOString() },
    ]);
    expect(store.find).toHaveBeenCalledWith([
      { chatId: 'chat', userId: 'a' },
      { chatId: 'chat', userId: 'b' },
    ]);
  });

  it('keys values by chat', async () => {
    store.find.mockResolvedValue([
      { chatId: 'one', userId: 'x', lastSeenAt: at },
    ]);

    await expect(
      service.byChat([{ chatId: 'one', userId: 'x' }]),
    ).resolves.toEqual(new Map([['one', at]]));
  });
});
