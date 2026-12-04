import { Inject, Injectable } from '@nestjs/common';
import {
  DocumentSnapshot,
  FieldValue,
  Firestore,
  Timestamp,
} from 'firebase-admin/firestore';

import { FIRESTORE } from '../firebase/firebase.tokens';
import { withDeadline } from '../firebase/with-deadline';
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

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Unexpected document shape');
  return value;
}

function time(value: unknown): Date {
  if (!(value instanceof Timestamp)) {
    throw new Error('Unexpected document shape');
  }
  return value.toDate();
}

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

  private chat(chatId: string) {
    return this.firestore.collection('chats').doc(chatId);
  }
}
