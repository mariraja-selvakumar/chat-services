import { Inject, Injectable } from '@nestjs/common';
import { FieldValue, Firestore } from 'firebase-admin/firestore';

import { FIRESTORE } from '../firebase/firebase.tokens';
import { withDeadline } from '../firebase/with-deadline';
import { time } from './firestore-values';

export interface ChatUser {
  chatId: string;
  userId: string;
}

export interface LastSeen extends ChatUser {
  lastSeenAt: Date;
}

/**
 * When users last viewed a chat. It does no authorization: callers decide whose
 * values may be written or shown.
 */
@Injectable()
export class LastSeenStore {
  constructor(@Inject(FIRESTORE) private readonly firestore: Firestore) {}

  /** Records "now" for the user and returns the time the server set. */
  touch(chatId: string, userId: string): Promise<Date> {
    return withDeadline(this.write({ chatId, userId }));
  }

  /** The recorded values, in one batch read. Pairs without one are left out. */
  find(pairs: ChatUser[]): Promise<LastSeen[]> {
    return withDeadline(this.read(pairs));
  }

  private async write(pair: ChatUser): Promise<Date> {
    const document = this.document(pair);
    await document.set({
      userId: pair.userId,
      lastSeenAt: FieldValue.serverTimestamp(),
    });
    // The server set the time, so read it back.
    return time((await document.get()).get('lastSeenAt'));
  }

  private async read(pairs: ChatUser[]): Promise<LastSeen[]> {
    if (pairs.length === 0) return [];

    const snapshots = await this.firestore.getAll(
      ...pairs.map((pair) => this.document(pair)),
    );
    // getAll returns snapshots in the order they were asked for.
    return pairs.flatMap((pair, index) => {
      const snapshot = snapshots[index];
      return snapshot.exists
        ? [{ ...pair, lastSeenAt: time(snapshot.get('lastSeenAt')) }]
        : [];
    });
  }

  private document({ chatId, userId }: ChatUser) {
    return this.firestore
      .collection('chats')
      .doc(chatId)
      .collection('lastSeen')
      .doc(userId);
  }
}
