import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ExecutionContext,
  NotFoundException,
} from '@nestjs/common';

import type { ChatsService } from '../chats.service';
import { ChatMemberGuard } from './chat-member.guard';

describe('ChatMemberGuard', () => {
  const findMembership = jest.fn();
  const guard = new ChatMemberGuard({
    findMembership,
  } as unknown as ChatsService);

  beforeEach(() => findMembership.mockReset());

  function contextFor(request: object): ExecutionContext {
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  const chatId = randomUUID();
  const user = { userId: randomUUID() };

  it('lets a member through and records the membership', async () => {
    const membership = { chatId, userId: user.userId, role: 'member' };
    findMembership.mockResolvedValue(membership);
    const request = { params: { chatId }, user };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(findMembership).toHaveBeenCalledWith(chatId, user.userId);
    expect(request).toMatchObject({ membership });
  });

  it('answers 404 to a non-member', async () => {
    findMembership.mockResolvedValue(null);

    await expect(
      guard.canActivate(contextFor({ params: { chatId }, user })),
    ).rejects.toThrow(new NotFoundException('Chat not found'));
  });

  it.each(['1', 'abc', `${chatId}x`, undefined])(
    'rejects the chat ID %s before querying',
    async (value) => {
      await expect(
        guard.canActivate(contextFor({ params: { chatId: value }, user })),
      ).rejects.toThrow(BadRequestException);
      expect(findMembership).not.toHaveBeenCalled();
    },
  );
});
