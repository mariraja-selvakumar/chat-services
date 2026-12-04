import { randomUUID } from 'node:crypto';

import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Firestore } from 'firebase-admin/firestore';

import { FirebaseModule } from '../../src/firebase/firebase.module';
import { FIRESTORE } from '../../src/firebase/firebase.tokens';
import { LastSeenStore } from '../../src/messaging/last-seen.store';
import { emptyFirestore } from '../setup/test-firestore';

describe('LastSeenStore (integration)', () => {
  let moduleRef: TestingModule;
  let store: LastSeenStore;
  let firestore: Firestore;
  const chatId = randomUUID();
  const userId = randomUUID();

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        FirebaseModule,
      ],
      providers: [LastSeenStore],
    }).compile();
    store = moduleRef.get(LastSeenStore);
    firestore = moduleRef.get<Firestore>(FIRESTORE);
  });

  afterEach(async () => {
    await emptyFirestore();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('stores one value per chat and user, with a server time', async () => {
    const at = await store.touch(chatId, userId);

    const document = await firestore
      .doc(`chats/${chatId}/lastSeen/${userId}`)
      .get();
    expect(Object.keys(document.data() ?? {}).sort()).toEqual([
      'lastSeenAt',
      'userId',
    ]);
    expect(document.get('userId')).toBe(userId);
    await expect(store.find([{ chatId, userId }])).resolves.toEqual([
      { chatId, userId, lastSeenAt: at },
    ]);
  });

  it('overwrites the earlier value', async () => {
    const first = await store.touch(chatId, userId);

    const second = await store.touch(chatId, userId);

    expect(second.getTime()).toBeGreaterThan(first.getTime());
    await expect(store.find([{ chatId, userId }])).resolves.toEqual([
      { chatId, userId, lastSeenAt: second },
    ]);
  });

  it('reads several at once, leaving out those never recorded', async () => {
    const otherChat = randomUUID();
    const otherUser = randomUUID();
    await store.touch(chatId, userId);
    await store.touch(otherChat, otherUser);

    const found = await store.find([
      { chatId, userId: otherUser },
      { chatId: otherChat, userId: otherUser },
      { chatId, userId },
    ]);

    expect(found.map((entry) => [entry.chatId, entry.userId])).toEqual([
      [otherChat, otherUser],
      [chatId, userId],
    ]);
    await expect(store.find([])).resolves.toEqual([]);
  });
});
