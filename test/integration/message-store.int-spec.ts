import { randomUUID } from 'node:crypto';

import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Firestore } from 'firebase-admin/firestore';

import { FirebaseModule } from '../../src/firebase/firebase.module';
import { FIRESTORE } from '../../src/firebase/firebase.tokens';
import { Message, MessageStore } from '../../src/messaging/message.store';
import { emptyFirestore } from '../setup/test-firestore';

describe('MessageStore (integration)', () => {
  let moduleRef: TestingModule;
  let store: MessageStore;
  let firestore: Firestore;
  let chatId: string;
  const sender = randomUUID();

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        FirebaseModule,
      ],
      providers: [MessageStore],
    }).compile();
    store = moduleRef.get(MessageStore);
    firestore = moduleRef.get<Firestore>(FIRESTORE);
  });

  beforeEach(() => {
    chatId = randomUUID();
  });

  afterEach(async () => {
    await emptyFirestore();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  async function send(count: number, chat = chatId): Promise<Message[]> {
    const sent: Message[] = [];
    for (let i = 0; i < count; i += 1) {
      sent.push(await store.create(chat, sender, `message ${i}`));
    }
    return sent;
  }

  async function page(
    limit: number,
    before?: string,
    visibleFrom: Date | null = null,
  ) {
    const result = await store.list(chatId, { limit, before, visibleFrom });
    return (
      result && {
        contents: result.messages.map((message) => message.content),
        nextCursor: result.nextCursor,
      }
    );
  }

  it('writes the message and the chat summary together', async () => {
    const message = await store.create(chatId, sender, '  spaced  ');

    expect(message).toMatchObject({
      chatId,
      senderId: sender,
      content: '  spaced  ',
      readBy: {},
    });
    expect(message.id).toMatch(/^[A-Za-z0-9]{20}$/);
    const last = await store.lastMessages([chatId]);
    expect(last.get(chatId)).toEqual({
      id: message.id,
      senderId: sender,
      preview: '  spaced  ',
      createdAt: message.createdAt,
    });
  });

  it('keeps only member-independent data in Firestore', async () => {
    await send(1);

    const chat = await firestore.collection('chats').doc(chatId).get();
    expect(Object.keys(chat.data() ?? {})).toEqual(['lastMessage']);
  });

  it('cuts the preview at 200 characters without splitting one', async () => {
    await store.create(chatId, sender, '😀'.repeat(300));

    const last = await store.lastMessages([chatId]);

    expect(last.get(chatId)?.preview).toBe('😀'.repeat(200));
  });

  it('reads several chats at once, skipping those without messages', async () => {
    const other = randomUUID();
    await send(2);
    await send(1, other);

    const last = await store.lastMessages([chatId, other, randomUUID()]);

    expect([...last.keys()].sort()).toEqual([chatId, other].sort());
    expect(last.get(chatId)?.preview).toBe('message 1');
    await expect(store.lastMessages([])).resolves.toEqual(new Map());
  });

  it.each([
    ['an empty chat', 0, [], false],
    ['fewer than the limit', 2, ['message 1', 'message 0'], false],
    ['exactly the limit', 3, ['message 2', 'message 1', 'message 0'], false],
    [
      'one more than the limit',
      4,
      ['message 3', 'message 2', 'message 1'],
      true,
    ],
  ])('pages %s', async (_case, count, contents, more) => {
    const sent = await send(count);

    const result = await page(3);

    expect(result?.contents).toEqual(contents);
    expect(result?.nextCursor).toBe(more ? sent[1].id : null);
  });

  it('continues after the cursor', async () => {
    const sent = await send(5);

    await expect(page(2, sent[3].id)).resolves.toEqual({
      contents: ['message 2', 'message 1'],
      nextCursor: sent[1].id,
    });
    await expect(page(2, sent[0].id)).resolves.toEqual({
      contents: [],
      nextCursor: null,
    });
  });

  it('rejects a cursor that is not a message of this chat', async () => {
    const [elsewhere] = await send(1, randomUUID());

    await expect(page(2, elsewhere.id)).resolves.toBeNull();
    await expect(page(2, 'a'.repeat(20))).resolves.toBeNull();
  });

  it('hides everything before the visible start', async () => {
    const sent = await send(4);
    const from = sent[2].createdAt;

    await expect(page(10, undefined, from)).resolves.toEqual({
      contents: ['message 3', 'message 2'],
      nextCursor: null,
    });
    await expect(page(1, sent[3].id, from)).resolves.toEqual({
      contents: ['message 2'],
      nextCursor: null,
    });
    await expect(page(10, sent[1].id, from)).resolves.toBeNull();
  });

  it('pages concurrent messages with no gaps or repeats', async () => {
    const sent = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        store.create(chatId, sender, `concurrent ${i}`),
      ),
    );

    const read = async () => {
      const ids: string[] = [];
      let before: string | undefined;
      do {
        const result = await store.list(chatId, {
          limit: 4,
          before,
          visibleFrom: null,
        });
        ids.push(...result!.messages.map((message) => message.id));
        before = result!.nextCursor ?? undefined;
      } while (before);
      return ids;
    };

    const first = await read();
    expect(first.sort()).toEqual(sent.map((message) => message.id).sort());
    await expect(read().then((ids) => ids.sort())).resolves.toEqual(first);
  });

  describe('markRead', () => {
    const mark = (
      messageId: string,
      readerId: string,
      visibleFrom: Date | null = null,
      chat = chatId,
    ) => store.markRead({ chatId: chat, messageId, readerId, visibleFrom });

    const stored = async (messageId: string) => {
      const result = await store.list(chatId, {
        limit: 100,
        visibleFrom: null,
      });
      return result!.messages.find((message) => message.id === messageId)!;
    };

    it('keeps the first time, however often it is called', async () => {
      const [message] = await send(1);
      const reader = randomUUID();

      const first = await mark(message.id, reader);
      const again = await mark(message.id, reader);

      expect(first).toEqual({ status: 'read', readAt: expect.any(Date) });
      expect(again).toEqual(first);
      const { readBy } = await stored(message.id);
      expect(Object.keys(readBy)).toEqual([reader]);
    });

    // D-034: simultaneous calls may report times a few milliseconds apart.
    it('leaves one entry after simultaneous calls by one reader', async () => {
      const [message] = await send(1);
      const reader = randomUUID();

      const outcomes = await Promise.all(
        Array.from({ length: 5 }, () => mark(message.id, reader)),
      );

      expect(outcomes.every((outcome) => outcome.status === 'read')).toBe(true);
      const { readBy } = await stored(message.id);
      expect(Object.keys(readBy)).toEqual([reader]);
      await expect(mark(message.id, reader)).resolves.toEqual({
        status: 'read',
        readAt: readBy[reader],
      });
    });

    it('keeps every reader when a full group marks at once', async () => {
      const [message] = await send(1);
      const readers = Array.from({ length: 99 }, () => randomUUID());

      const outcomes = await Promise.all(
        readers.map((reader) => mark(message.id, reader)),
      );

      expect(outcomes.every((outcome) => outcome.status === 'read')).toBe(true);
      const { readBy } = await stored(message.id);
      expect(Object.keys(readBy).sort()).toEqual(readers.sort());
    });

    it('leaves the rest of the message alone', async () => {
      const [message] = await send(1);

      await mark(message.id, randomUUID());

      await expect(stored(message.id)).resolves.toMatchObject({
        content: message.content,
        senderId: sender,
        createdAt: message.createdAt,
      });
    });

    it('refuses the sender and writes nothing', async () => {
      const [message] = await send(1);

      await expect(mark(message.id, sender)).resolves.toEqual({
        status: 'own-message',
      });
      await expect(stored(message.id)).resolves.toMatchObject({ readBy: {} });
    });

    it('does not find a message that is absent or elsewhere', async () => {
      const [elsewhere] = await send(1, randomUUID());
      const missing = { status: 'not-found' };

      await expect(mark(elsewhere.id, randomUUID())).resolves.toEqual(missing);
      await expect(mark('a'.repeat(20), randomUUID())).resolves.toEqual(
        missing,
      );
    });

    it('does not find a hidden message, even for its sender', async () => {
      const [early, later] = await send(2);
      const from = later.createdAt;
      const missing = { status: 'not-found' };

      await expect(mark(early.id, randomUUID(), from)).resolves.toEqual(
        missing,
      );
      await expect(mark(early.id, sender, from)).resolves.toEqual(missing);
      await expect(mark(later.id, randomUUID(), from)).resolves.toMatchObject({
        status: 'read',
      });
      await expect(stored(early.id)).resolves.toMatchObject({ readBy: {} });
    });
  });
});
