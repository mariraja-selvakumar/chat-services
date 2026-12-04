# 04. Firestore Design

**Confirmed:** Firestore stores messages, read receipts and last-seen information. PostgreSQL remains the source of truth for membership and authorization. The Firebase project and Firestore database already exist and are not recreated.

**The structure below is Approved** (D-015 to D-019, D-029, D-034).

## Responsibility boundary

| Question | Answered by |
| --- | --- |
| Does this user exist? Is this user in this chat? Who are the members? | PostgreSQL only |
| What was said, when, and has it been read? When did a user last view the chat? | Firestore only |

Firestore never stores member lists, emails, names or password data.

## Collection structure (D-015)

```text
chats/{chatId}                        chatId = PostgreSQL chats.id
├── (fields) lastMessage
├── messages/{messageId}              messageId = Firestore auto ID
└── lastSeen/{userId}                 userId = PostgreSQL users.id
```

Why subcollections: a message can only be addressed together with its chat, so a membership check on `chatId` also covers the message. A message from another chat cannot be reached by guessing its ID.

The `chats/{chatId}` document is created by the first message (merge write). A chat with no messages may have no document; code must treat that as normal. Subcollections can exist without it.

## Message document

`chats/{chatId}/messages/{messageId}`

| Field | Type | Notes |
| --- | --- | --- |
| chatId | string | Matches the parent; kept for self-describing documents |
| senderId | string | PostgreSQL user ID, taken from the JWT |
| content | string | 1 to 4000 characters |
| createdAt | timestamp | `FieldValue.serverTimestamp()` |
| readBy | map&lt;userId, timestamp&gt; | Empty at creation; this is the read receipt |

## Chat document

| Field | Type | Notes |
| --- | --- | --- |
| lastMessage.id | string | |
| lastMessage.senderId | string | |
| lastMessage.preview | string | First 200 characters of the content |
| lastMessage.createdAt | timestamp | Server timestamp |

Written in the **same batched write** as the message, so they cannot disagree (D-019). It is a copy for the chat list; the messages subcollection is authoritative.

## Read receipts (D-016)

Stored as `readBy.<userId>` on the message document.

- Groups are capped at 100 members, so the map has at most 99 entries.
- A self chat never has entries, because the sender cannot mark their own message.
- Entries of former members remain as history.
- Many members marking the same new message at once all write one document. The real service limits sustained writes to a single document, so this is the first thing to revisit if large groups see errors.
- Listing messages returns read state with no extra reads.
- Marking read (**no transaction**, D-034): load the message (404 if absent or hidden), reject if the caller is the sender, keep an existing value, otherwise set only `readBy.<userId>` to the server timestamp and read it back.
- Readers cannot overwrite one another. If one user's calls overlap, the later time may replace the earlier.
- The transaction first designed was measured on the emulator and dropped: simultaneous readers contended until requests timed out.
- Build the field path with `new FieldPath('readBy', userId)`, not string concatenation.

Alternative considered: `messages/{messageId}/readReceipts/{userId}`. It suits much larger groups but costs extra reads per listed message.

## Last seen (D-017)

`chats/{chatId}/lastSeen/{userId}`

| Field | Type | Notes |
| --- | --- | --- |
| userId | string | Same as the document ID |
| lastSeenAt | timestamp | Server timestamp, overwritten on each update |

Per chat and per user. It is not an application-wide "online" status. Documents of former members stay in Firestore but are not returned.

## Timestamp handling

- All stored times are Firestore `Timestamp` values set by the server. Client clocks are never used.
- The API converts them to ISO 8601 UTC strings (for example `2026-12-04T10:15:30.123Z`). SDK types do not leave the store classes.
- A server timestamp's value is not known to the writer before commit, so the document is read back to build the response.
- JavaScript dates keep milliseconds while Firestore keeps microseconds. Never rebuild a pagination cursor from an ISO string; use the document snapshot.

## Message ordering

- Order by `createdAt` descending. Firestore uses the document ID as the implicit tie-breaker, so the order is total and repeatable.
- Auto IDs are random and are **not** used to infer order.
- Messages are ordered by commit time on the server, which may differ from the order in which a user pressed "send" on slow networks.

## Pagination (D-018)

`GET /chat/:chatId/messages?limit=50&before=<messageId>`

1. `limit` defaults to 50, maximum 100.
2. Query `orderBy('createdAt', 'desc')`.
3. If `before` is given, load that message snapshot from this chat (400 if it does not exist) and `startAfter` it.
4. Fetch `limit + 1` documents. If the extra one exists, drop it and return the last kept ID as `nextCursor`; otherwise `nextCursor` is `null`.

Results are newest first. Offset pagination is not used because Firestore bills and reads the skipped documents. This single-field ordering within one subcollection needs no composite index.

## History visibility (D-029)

A member with `history_from` set (added to a group later) may see only messages with `createdAt >= history_from`. The API applies this, since Firestore knows nothing about membership:

- Message list: add `where('createdAt', '>=', historyFrom)` to the query (same field as the ordering, so no composite index).
- A `before` cursor pointing at a hidden message is rejected with 400.
- Marking a hidden message as read returns 404.
- Chat list: a `lastMessage` older than `history_from` is returned as `null`.

`history_from` comes from the PostgreSQL clock and `createdAt` from Firestore, so messages sent within the clock difference of the moment of adding may fall on either side. Keep the database host time-synchronised.

## Chat list reads (D-019)

PostgreSQL returns the user's chats with type, name, other participant, member count and `history_from`. Firestore is then read in batches (`getAll`) for the `chats/{chatId}` documents and, for direct and self chats, the participant's `lastSeen` document. There is no per-chat query. Because there is no chat-list pagination initially, the cost grows with the number of chats a user has.

## Security and access

- Only the backend accesses Firestore, through the Admin SDK.
- **The Admin SDK bypasses Firestore Security Rules**, so authorization must be enforced in the API.
- Rules should deny all client access (D-024):

  ```text
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      match /{document=**} {
        allow read, write: if false;
      }
    }
  }
  ```

  Applying this changes the existing Firebase project. **Do not apply it without approval**, and first check whether anything else currently depends on the existing rules.
- Document IDs from requests are validated before being used in a path (a `/` would change the path).
- Credential handling is covered in [security guidelines](11-security-guidelines.md#firebase-service-account-protection).

## Using the existing project

The owner states the project is empty and used only for this service. Before first use of the real project, obtain and verify (see [open questions](decisions-log.md#open-questions)):

- Project ID, database ID (`(default)` or named) and region.
- The database is in **Native mode**, not Datastore mode.
- That it is still empty (no `chats` collection) and that no other application uses it.
- The current Security Rules.

## Time limits and outages (D-033)

- Every public store method gives up after 10 seconds (`src/firebase/with-deadline.ts`), and the API answers 503. The message list runs its two reads together, so the limit covers the request once. gRPC `UNAVAILABLE` and `DEADLINE_EXCEEDED` also become 503.
- **Giving up does not cancel the work.** A send that returned 503 may still be saved once Firestore is reachable, so a retry can create a duplicate.
- The delay between reconnection attempts is capped at 5 seconds. With the SDK default, requests kept failing long after an outage ended.
- `Firestore.terminate()` is **not** called at shutdown: after an outage the SDK is still retrying, and closing the client under it crashes the process.
- All of this was measured against the emulator with the connection refused. Behaviour against the real service has not been observed.

## Limits worth knowing

- Documents are limited to 1 MiB, well above the message size here.
- A single document sustains roughly one write per second before contention can appear. This affects `chats/{chatId}` only in an unusually busy conversation.
