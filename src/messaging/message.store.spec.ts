import { Firestore } from 'firebase-admin/firestore';

import { FIRESTORE_TIMEOUT_MS } from '../firebase/with-deadline';
import { LastSeenStore } from './last-seen.store';
import { MessageStore } from './message.store';

/** A Firestore that never answers. */
function silentFirestore(): Firestore {
  const never = () => new Promise<never>(() => undefined);
  const query = {
    orderBy: () => query,
    where: () => query,
    startAfter: () => query,
    limit: () => query,
    get: never,
  };
  const document = (): object => ({
    id: 'a'.repeat(20),
    get: never,
    set: never,
    collection: () => ({ ...query, doc: document }),
  });
  const batch = {
    create: () => batch,
    set: () => batch,
    commit: never,
  };
  return {
    collection: () => ({ doc: document }),
    batch: () => batch,
    getAll: never,
  } as unknown as Firestore;
}

describe('Stores when Firestore does not answer', () => {
  const store = new MessageStore(silentFirestore());
  const lastSeen = new LastSeenStore(silentFirestore());
  const page = { limit: 10, visibleFrom: null };

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['create', () => store.create('chat', 'user', 'hi')],
    ['list', () => store.list('chat', page)],
    ['list after a cursor', () => store.list('chat', { ...page, before: 'x' })],
    ['lastMessages', () => store.lastMessages(['chat'])],
    [
      'markRead',
      () =>
        store.markRead({
          chatId: 'chat',
          messageId: 'message',
          readerId: 'user',
          visibleFrom: null,
        }),
    ],
    ['touch', () => lastSeen.touch('chat', 'user')],
    ['find', () => lastSeen.find([{ chatId: 'chat', userId: 'user' }])],
  ])('stops waiting in %s', async (_case, call) => {
    const outcome = jest.fn();
    void call().catch(outcome);

    await jest.advanceTimersByTimeAsync(FIRESTORE_TIMEOUT_MS);

    expect(outcome).toHaveBeenCalledWith(expect.objectContaining({ code: 4 }));
  });
});
