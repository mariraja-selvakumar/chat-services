import { Inject, Injectable } from '@nestjs/common';
import {
  DocumentSnapshot,
  FieldPath,
  FieldValue,
  Firestore,
  Timestamp,
} from 'firebase-admin/firestore';

import { FIRESTORE } from '../firebase/firebase.tokens';
import { withDeadline } from '../firebase/with-deadline';
import { text, time } from './firestore-values';
import { PREVIEW_LENGTH } from './message.limits';

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  content: string;
  createdAt: Date;
  /** User ID to the time they read it. */
  readBy: Record<string, Date>;
}

export interface LastMessage {
  id: string;
  senderId: string;
  preview: string;
  createdAt: Date;
}

export interface MessagePageQuery {
  limit: number;
  /** Only messages older than this one. */
  before?: string;
  /** Only messages from this time on. */
  visibleFrom: Date | null;
}

export interface MessagePage {
  messages: Message[];
  nextCursor: string | null;
}

export interface ReadRequest {
  chatId: string;
  messageId: string;
  readerId: string;
  /** Only messages from this time on exist for the reader. */
  visibleFrom: Date | null;
}

export type ReadOutcome =
  | { status: 'read'; readAt: Date }
  | { status: 'not-found' }
  /** A sender cannot mark their own message. */
  | { status: 'own-message' };

function toMessage(snapshot: DocumentSnapshot): Message {
  const data = snapshot.data() ?? {};
  const readBy = (data.readBy ?? {}) as Record<string, unknown>;

  return {
    id: snapshot.id,
    chatId: text(data.chatId),
    senderId: text(data.senderId),
    content: text(data.content),
    createdAt: time(data.createdAt),
    readBy: Object.fromEntries(
      Object.entries(readBy).map(([userId, at]) => [userId, time(at)]),
    ),
  };
}

/**
 * All message reads and writes. It does no authorization: callers must have
 * checked membership in PostgreSQL first. Each public method gives up after a
 * time limit.
 */
@Injectable()
export class MessageStore {
  constructor(@Inject(FIRESTORE) private readonly firestore: Firestore) {}

  create(chatId: string, senderId: string, content: string): Promise<Message> {
    return withDeadline(this.write(chatId, senderId, content));
  }

  /** Newest first. Returns null if `before` is not a visible message. */
  list(chatId: string, query: MessagePageQuery): Promise<MessagePage | null> {
    return withDeadline(this.readPage(chatId, query));
  }

  /** The latest message of each chat that has one, in a single batch read. */
  lastMessages(chatIds: string[]): Promise<Map<string, LastMessage>> {
    return withDeadline(this.readLastMessages(chatIds));
  }

  /** Records the first time the reader read a message; later calls keep it. */
  markRead(request: ReadRequest): Promise<ReadOutcome> {
    return withDeadline(this.recordRead(request));
  }

  private async write(
    chatId: string,
    senderId: string,
    content: string,
  ): Promise<Message> {
    const chat = this.chat(chatId);
    const message = chat.collection('messages').doc();
    const createdAt = FieldValue.serverTimestamp();
    // Code points, so that an emoji is never cut in half.
    // oxlint-disable-next-line typescript/no-misused-spread
    const preview = [...content].slice(0, PREVIEW_LENGTH).join('');

    // One batch, so the message and the chat's summary cannot disagree.
    await this.firestore
      .batch()
      .create(message, {
        chatId,
        senderId,
        content,
        createdAt,
        readBy: {},
      })
      .set(
        chat,
        { lastMessage: { id: message.id, senderId, preview, createdAt } },
        { merge: true },
      )
      .commit();

    // The server set the time, so read it back.
    return toMessage(await message.get());
  }

  private async readPage(
    chatId: string,
    { limit, before, visibleFrom }: MessagePageQuery,
  ): Promise<MessagePage | null> {
    const messages = this.chat(chatId).collection('messages');
    let query = messages.orderBy('createdAt', 'desc');

    if (visibleFrom) {
      query = query.where('createdAt', '>=', Timestamp.fromDate(visibleFrom));
    }
    if (before) {
      // Start after the document itself: a Date would lose precision.
      const cursor = await messages.doc(before).get();
      if (
        !cursor.exists ||
        (visibleFrom && toMessage(cursor).createdAt < visibleFrom)
      ) {
        return null;
      }
      query = query.startAfter(cursor);
    }

    // One extra tells whether there is another page.
    const { docs } = await query.limit(limit + 1).get();
    const page = docs.slice(0, limit).map(toMessage);

    return {
      messages: page,
      nextCursor: docs.length > limit ? page[page.length - 1].id : null,
    };
  }

  private async readLastMessages(
    chatIds: string[],
  ): Promise<Map<string, LastMessage>> {
    const result = new Map<string, LastMessage>();
    if (chatIds.length === 0) return result;

    const snapshots = await this.firestore.getAll(
      ...chatIds.map((chatId) => this.chat(chatId)),
    );
    for (const snapshot of snapshots) {
      const last = snapshot.data()?.lastMessage as
        Record<string, unknown> | undefined;
      if (!last) continue;

      result.set(snapshot.id, {
        id: text(last.id),
        senderId: text(last.senderId),
        preview: text(last.preview),
        createdAt: time(last.createdAt),
      });
    }
    return result;
  }

  // No transaction (D-034): members marking one message at once would contend
  // for it until requests time out. Each reader writes only their own entry,
  // so readers cannot overwrite one another, and the fields checked first
  // never change.
  private async recordRead({
    chatId,
    messageId,
    readerId,
    visibleFrom,
  }: ReadRequest): Promise<ReadOutcome> {
    const document = this.chat(chatId).collection('messages').doc(messageId);

    const snapshot = await document.get();
    if (!snapshot.exists) return { status: 'not-found' };

    const message = toMessage(snapshot);
    if (visibleFrom && message.createdAt < visibleFrom) {
      return { status: 'not-found' };
    }
    if (message.senderId === readerId) return { status: 'own-message' };

    const existing = message.readBy[readerId];
    if (existing) return { status: 'read', readAt: existing };

    await document.update(
      new FieldPath('readBy', readerId),
      FieldValue.serverTimestamp(),
    );
    // The server set the time, so read it back.
    const { readBy } = toMessage(await document.get());
    return { status: 'read', readAt: readBy[readerId] };
  }

  private chat(chatId: string) {
    return this.firestore.collection('chats').doc(chatId);
  }
}
