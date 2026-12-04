# 05. API Specification

**Confirmed:** the six endpoint methods and paths (sections 1 to 6) and JWT authentication. Identifying the other participant by `participantId` is Approved (D-026).

**Approved:** all other request body details, validation limits, response shapes, status codes, error cases, the `before` query parameter and the four authentication endpoints. See D-011 to D-014, D-016 to D-020, D-027 to D-031, D-033, D-034, D-036 and D-037. Group member and authentication endpoints are additional to the six.

## Conventions (D-020)

- JSON requests and responses, camelCase keys. Form-encoded bodies are also parsed, but are not part of this specification. No path prefix or version segment, so paths match the confirmed list exactly.
- `Authorization: Bearer <accessToken>` on every endpoint except register, login, refresh and logout.
- User and chat IDs are UUIDs, accepted in either letter case and returned in lowercase. Message IDs are 20-character Firestore auto IDs (`^[A-Za-z0-9]{20}$`).
- Times are ISO 8601 UTC strings.
- Successful responses return the resource directly, without an envelope.
- Unknown properties are rejected with 400 in request bodies and in the message list query, including names such as `__proto__`, `constructor` and `toString`. Other routes ignore query strings, and routes that read no body ignore one (D-036).
- A body (or the message list query) nested more than five levels deep, with an object of more than 20 properties, or with a list of more than 100 items is rejected with 400 (D-037).

## Errors

NestJS default shape:

```json
{ "statusCode": 400, "message": ["content should not be empty"], "error": "Bad Request" }
```

`message` is a string or a list of strings. Some responses have no `error` field: 401 for a missing or invalid access token, 413, 415 and 429.

Common to all protected endpoints, not repeated below:

| Status | When |
| --- | --- |
| 400 | Invalid body, query or path format. A body that is not valid JSON answers `Request body is not valid JSON`, without quoting it |
| 401 | Token missing, malformed, expired or wrongly signed |
| 413 | Body larger than 100 kB (also on public endpoints) |
| 415 | Unsupported character set or content encoding |
| 500 | Unexpected error (generic message) |
| 503 | A data store is temporarily unavailable (`Service temporarily unavailable`); a Firestore operation is given up after 10 seconds (D-033) |

For `/chat/:chatId/...`: a chat that does not exist and a chat the caller is not a member of **both** return `404 Chat not found`, so membership is not revealed (D-014).

## 1. Create chat

`POST /chat/create`

| Item | Detail |
| --- | --- |
| Purpose | Create a group, or create (or return) a direct or self chat |
| Authentication | Required |
| Authorization | Any authenticated user; the creator is taken from the token |
| Path / query | None |

Direct chat (use your own ID for a self chat):

```json
{ "type": "direct", "participantId": "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10" }
```

Group:

```json
{ "type": "group", "name": "Project team", "participantIds": ["0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10"] }
```

| Field | Rules |
| --- | --- |
| type | Required: `direct` or `group` |
| participantId | `direct` only, required, UUID; may be the caller's own |
| name | `group` only, required, 1 to 100 characters after trimming |
| participantIds | `group` only, required, 1 to 99 unique UUIDs, not including the caller |

Fields belonging to the other type are rejected.

Response: `201 Created` for a new chat; `200 OK` if the direct or self chat already existed. Groups always return 201.

```json
{
  "id": "3c6c9d52-8d5e-4b6b-a0f1-6f2b9f1c7a44",
  "type": "direct",
  "name": null,
  "participant": { "id": "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10", "displayName": "Asha" },
  "memberCount": 2,
  "createdAt": "2026-12-04T10:00:00.000Z"
}
```

For a group, `name` is set and `participant` is `null`. For a self chat, `participant` is the caller and `memberCount` is 1.

| Error | When |
| --- | --- |
| 400 | Missing, invalid or mismatched fields; more than 99 or duplicate participants; caller listed in `participantIds` |
| 404 | A participant does not exist (nothing is created) |

## 2. Send message

`POST /chat/:chatId/message/send`

| Item | Detail |
| --- | --- |
| Purpose | Add a message to a chat |
| Authentication | Required |
| Authorization | Caller is a member of the chat |
| Path | `chatId` (UUID) |

Body:

```json
{ "content": "Hello!" }
```

| Field | Rules |
| --- | --- |
| content | Required string, 1 to 4000 characters, not only whitespace. Stored as sent |

`senderId` and timestamps are never accepted from the client.

Response `201 Created`: a message object.

```json
{
  "id": "Qm3xT9aLk2PzVb7NcR1d",
  "chatId": "3c6c9d52-8d5e-4b6b-a0f1-6f2b9f1c7a44",
  "senderId": "9a1d4c7e-1111-4f0a-8c2b-2d9e6b5a3f21",
  "content": "Hello!",
  "createdAt": "2026-12-04T10:15:30.123Z",
  "readBy": {}
}
```

| Error | When |
| --- | --- |
| 400 | Invalid `content` |
| 404 | Chat not found or caller not a member |

Retrying after a network failure **or a 503** can create a duplicate: a send that timed out may still be saved (D-033). There is no idempotency key initially.

## 3. List messages

`GET /chat/:chatId/messages?limit=50`

| Item | Detail |
| --- | --- |
| Purpose | Read a page of messages, newest first |
| Authentication | Required |
| Authorization | Caller is a member of the chat |
| Path | `chatId` (UUID) |
| Body | None |

| Query | Rules | Status |
| --- | --- | --- |
| limit | Optional integer 1 to 100, default 50 | `limit` Confirmed; range and default Approved (D-018) |
| before | Optional message ID; returns messages older than it | Approved (D-018) |

Response `200 OK`:

```json
{
  "items": [
    {
      "id": "Qm3xT9aLk2PzVb7NcR1d",
      "chatId": "3c6c9d52-8d5e-4b6b-a0f1-6f2b9f1c7a44",
      "senderId": "9a1d4c7e-1111-4f0a-8c2b-2d9e6b5a3f21",
      "content": "Hello!",
      "createdAt": "2026-12-04T10:15:30.123Z",
      "readBy": { "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10": "2026-12-04T10:16:02.000Z" }
    }
  ],
  "nextCursor": null,
  "lastSeen": [
    { "userId": "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10", "lastSeenAt": "2026-12-04T10:16:00.000Z" }
  ]
}
```

Members added later receive only messages from their history start (D-029). `lastSeen` lists only **current** members who have recorded a value. Listing messages does **not** mark anything read or update last seen.

| Error | When |
| --- | --- |
| 400 | `limit` out of range or not an integer; `before` malformed, not a message of this chat, or not visible to the caller |
| 404 | Chat not found or caller not a member |

## 4. Mark message as read

`POST /chat/:chatId/message/:messageId/read`

| Item | Detail |
| --- | --- |
| Purpose | Record that the caller has read a message |
| Authentication | Required |
| Authorization | Caller is a member, the message is visible to them, and they are not the sender |
| Path | `chatId` (UUID), `messageId` (message ID: 20 letters or digits) |
| Body | None; any property is rejected with 400 |

Response `200 OK`. Repeating the call returns the original `readAt`. If one user's calls overlap, the times may differ by the time between them (D-034).

```json
{
  "messageId": "Qm3xT9aLk2PzVb7NcR1d",
  "userId": "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10",
  "readAt": "2026-12-04T10:16:02.000Z"
}
```

| Error | When |
| --- | --- |
| 400 | Malformed `chatId` or `messageId`, a body property, or the caller sent the message |
| 404 | Chat not found or caller not a member; message not found in this chat or older than the caller's history start |

## 5. Update last seen

`POST /chat/:chatId/lastseen`

| Item | Detail |
| --- | --- |
| Purpose | Record that the caller is viewing the chat now |
| Authentication | Required |
| Authorization | Caller is a member; updates only the caller's own value |
| Path | `chatId` (UUID) |
| Body | None; the server supplies the time, and any property is rejected with 400 |

Response `200 OK`:

```json
{
  "chatId": "3c6c9d52-8d5e-4b6b-a0f1-6f2b9f1c7a44",
  "userId": "9a1d4c7e-1111-4f0a-8c2b-2d9e6b5a3f21",
  "lastSeenAt": "2026-12-04T10:20:00.000Z"
}
```

Each call overwrites the earlier time. Sending or listing messages does not update it.

| Error | When |
| --- | --- |
| 400 | Malformed `chatId`, or a body property |
| 404 | Chat not found or caller not a member |

## 6. List a user's chats

`GET /user/:userId/chats`

| Item | Detail |
| --- | --- |
| Purpose | List the chats the user belongs to |
| Authentication | Required |
| Authorization | `userId` must equal the caller's ID |
| Path | `userId` (UUID) |
| Query / body | None (no pagination initially) |

Response `200 OK`, most recent activity first: the visible `lastMessage.createdAt`, otherwise the time the chat was created (or the caller was added):

```json
{
  "items": [
    {
      "id": "3c6c9d52-8d5e-4b6b-a0f1-6f2b9f1c7a44",
      "type": "direct",
      "name": null,
      "participant": { "id": "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10", "displayName": "Asha" },
      "memberCount": 2,
      "createdAt": "2026-12-04T10:00:00.000Z",
      "lastMessage": {
        "id": "Qm3xT9aLk2PzVb7NcR1d",
        "senderId": "9a1d4c7e-1111-4f0a-8c2b-2d9e6b5a3f21",
        "preview": "Hello!",
        "createdAt": "2026-12-04T10:15:30.123Z"
      },
      "participantLastSeenAt": "2026-12-04T10:16:00.000Z"
    }
  ]
}
```

For groups, `participant` and `participantLastSeenAt` are `null`. `lastMessage` and `participantLastSeenAt` are also `null` when there is no visible value. In a self chat the participant is the caller, so the value is their own. It is not filtered by history start: only group members added later have one, and groups have no participant.

| Error | When |
| --- | --- |
| 403 | `userId` is not the caller |

## Group member endpoints (Approved, D-028)

A member object:

```json
{ "userId": "0b8f6f0e-2c43-4a8b-9d1e-5a4a2f7c9e10", "displayName": "Asha", "role": "member", "joinedAt": "2026-12-04T10:00:00.000Z" }
```

All three require authentication and membership of the chat (otherwise 404). Members are listed longest-standing first.

### List members

`GET /chat/:chatId/members`: any member, any chat type. `200 OK`: `{ "items": [ member ] }`.

### Add a member

`POST /chat/:chatId/members`: group admin only. Body: `{ "userId": "<uuid>" }`. `201 Created`: the member.

| Error | When |
| --- | --- |
| 400 | Invalid `userId`; the chat is not a group |
| 403 | Caller is not the admin |
| 404 | User does not exist |
| 409 | Already a member; group already has 100 members |

### Remove a member or leave

`DELETE /chat/:chatId/members/:userId`: the admin may remove anyone; a member may remove only themselves (leave). `204 No Content`. If the admin leaves, the longest-standing member becomes admin.

| Error | When |
| --- | --- |
| 400 | Invalid `userId`; the chat is not a group |
| 403 | Non-admin removing someone else |
| 404 | The target is not a member |

## Authentication endpoints (Approved, D-012, D-030)

These are **not** among the six required APIs. All four are public (no access token).

Register, login and refresh are rate limited per client IP address and per endpoint (D-031). Every request that reaches the route counts, including ones that fail validation; a body the parser refuses (not JSON, too large, unsupported encoding) does not. Over the limit the response is `429` with `{ "statusCode": 429, "message": "Too many requests" }`. Email, display name, group name and message content may not contain NUL characters or unpaired surrogates, and their lengths are counted in Unicode code points. Password and refresh token lengths are counted by the validation library, which does not count emoji variation selectors.

### Register

`POST /auth/register`

| Field | Rules |
| --- | --- |
| email | Required, valid email, up to 254 characters; trimmed and lowercased |
| password | Required, 8 to 128 characters |
| displayName | Required, 1 to 100 characters after trimming |

`201 Created`: `{ "id", "email", "displayName", "createdAt" }`. Never includes password data.

Errors: 400 invalid input; 409 email already registered; 429 more than 5 requests a minute (D-031).

### Login

`POST /auth/login`

Body: `email`, `password` (required strings, at most 254 and 128 characters).

`200 OK`:

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "refreshToken": "<opaque string>",
  "refreshExpiresIn": 604800,
  "userId": "<uuid>"
}
```

Errors: 400 invalid input; 401 with one generic message for unknown email or wrong password; 429 more than 5 requests a minute (D-031).

### Refresh

`POST /auth/refresh`

Body: `{ "refreshToken": "<opaque string>" }` (required, at most 200 characters).

`200 OK`: the same shape as login, with a new access token **and a new refresh token**. The old refresh token stops working, and the new one lasts 7 days from now (the default of `REFRESH_TOKEN_EXPIRES_IN`).

Errors: 400 invalid input; 429 more than 20 requests a minute (D-031); 401 with one generic message if the token is unknown, expired, revoked or already used. Presenting an already used token also revokes the whole session, so clients must not send two refreshes with the same token (including a blind retry after a lost response).

### Logout

`POST /auth/logout`

Body: `{ "refreshToken": "<opaque string>" }`.

`204 No Content`. Revokes that session only. Also 204 for an unknown or already revoked token. An access token already issued stays valid until it expires (15 minutes by default, `JWT_EXPIRES_IN`).

Errors: 400 invalid input.
