# 01. Requirements

Status labels are defined in the [overview](00-project-overview.md#status-labels-used-in-these-documents). Request and response details live only in the [API specification](05-api-specification.md).

## Functional requirements

### Users

| ID | Requirement | Status |
| --- | --- | --- |
| FR-U1 | Users are stored in PostgreSQL | Confirmed |
| FR-U2 | A user can register with email, password and display name | Approved (D-012) |
| FR-U3 | Email addresses are unique, compared case-insensitively | Approved (D-010) |
| FR-U4 | A user can list their own chats, and only their own | Confirmed (endpoint); own-only rule Approved (D-014) |

### Authentication

| ID | Requirement | Status |
| --- | --- | --- |
| FR-A1 | Authentication uses JWT validated through Passport | Confirmed |
| FR-A2 | Every endpoint requires a valid access token except register, login, refresh and logout | Approved (D-012, D-030) |
| FR-A3 | A user logs in with email and password and receives an access token and a refresh token | Approved (D-012, D-030) |
| FR-A4 | The caller's identity comes only from the token, never from a request body | Approved (D-013) |
| FR-A5 | Access tokens expire after 15 minutes | Approved (D-030) |
| FR-A6 | A refresh token returns a new access token and a new refresh token; it lasts 7 days from issue | Approved (D-030) |
| FR-A7 | Reusing an already used refresh token revokes that session | Approved (D-030) |
| FR-A8 | Logout revokes the current session only | Approved (D-030) |

### Chats

| ID | Requirement | Status |
| --- | --- | --- |
| FR-C1 | Direct (two users), self (one user) and group chats are supported | Approved (D-027) |
| FR-C2 | An authenticated user can create a direct chat with another existing user, identified by user ID | Confirmed; by user ID Approved (D-026) |
| FR-C3 | A user can chat with themselves: one personal chat per user | Approved (D-027) |
| FR-C4 | There is at most one direct chat per pair (and one self chat per user); creating it again returns the existing one | Approved (D-011, D-027) |
| FR-C5 | Chats and chat members are stored in PostgreSQL, which alone decides membership | Confirmed |
| FR-C6 | Direct and self chat membership is fixed at creation | Approved (D-011, D-027) |
| FR-C7 | The chat list shows chat type, the other participant or group name, the latest visible message and, for direct chats, last seen; most recently active first | Approved (D-019, D-027) |

### Groups

| ID | Requirement | Status |
| --- | --- | --- |
| FR-G1 | A group has a name (1 to 100 characters) and at most 100 members including its creator | Approved (D-028) |
| FR-G2 | The creator is the only admin | Approved (D-028) |
| FR-G3 | The admin can add and remove members | Approved (D-028) |
| FR-G4 | Any member can leave. If the admin leaves, the longest-standing remaining member becomes admin | Approved (D-028) |
| FR-G5 | Any member can list the members of their chat | Approved (D-028) |
| FR-G6 | A member added later reads only messages sent from the time they were added | Approved (D-029) |
| FR-G7 | A removed or departed member loses all access to the chat | Approved (D-029) |
| FR-G8 | A group with no members left is kept but unreachable | Approved (D-028) |

### Messaging

| ID | Requirement | Status |
| --- | --- | --- |
| FR-M1 | A chat member can send a message to the chat | Confirmed |
| FR-M2 | Messages are stored in Firestore | Confirmed |
| FR-M3 | Messages are text only, 1 to 4000 characters, not blank | Approved (D-020) |
| FR-M4 | Message time is assigned by the server, never by the client | Approved (D-015) |
| FR-M5 | A chat member can list messages with a `limit` (example value 50) | Confirmed |
| FR-M6 | Listing is ordered by server time, newest first, with a `before` cursor for older pages; limit defaults to 50, maximum 100 | Approved (D-018) |
| FR-M7 | Messages cannot be edited or deleted | Approved (D-020) |

### Read receipts

| ID | Requirement | Status |
| --- | --- | --- |
| FR-R1 | A chat member can mark a specific message as read | Confirmed |
| FR-R2 | Read receipts are stored in Firestore | Confirmed |
| FR-R3 | A sender cannot mark their own message as read (so a self chat has no read receipts) | Approved (D-016) |
| FR-R4 | Marking twice is harmless and keeps the first read time | Approved (D-016) |
| FR-R5 | Marking one message does not mark earlier messages | Approved (D-016) |
| FR-R6 | Read state is returned with each message in the message list | Approved (D-016) |

### Last seen

| ID | Requirement | Status |
| --- | --- | --- |
| FR-L1 | A chat member can update their last-seen information for a chat | Confirmed |
| FR-L2 | Last-seen information is stored in Firestore | Confirmed |
| FR-L3 | Last seen means "the last time this user reported viewing this chat", one value per user per chat, set from server time | Approved (D-017) |
| FR-L4 | It is readable through the message list and chat list responses (no separate read endpoint) | Approved (D-017) |
| FR-L5 | Only current members' last-seen values are returned | Approved (D-029) |

## Non-functional requirements

| ID | Requirement | Status |
| --- | --- | --- |
| NFR-1 | TypeScript strict mode | Confirmed |
| NFR-2 | PostgreSQL is the source of truth for membership and authorization | Confirmed |
| NFR-3 | All input is validated; unknown properties are rejected in bodies and in the message list query | Approved (D-020, D-036) |
| NFR-4 | No secrets in source control, responses or logs | Confirmed |
| NFR-5 | Development works the same on Manjaro Linux and Windows | Confirmed |
| NFR-6 | The API is documented with Swagger | Confirmed |
| NFR-7 | Behaviour is covered by Jest and Supertest tests | Confirmed (tools); levels in [testing strategy](10-testing-strategy.md) Approved (D-022) |
| NFR-8 | The API is stateless, so more instances can run without code changes | Approved (D-009) |
| NFR-9 | Message listing reads a bounded number of documents regardless of chat size | Approved (D-018) |
| NFR-10 | Schema changes happen only through migrations; `synchronize` is never enabled in production | Confirmed |

The README describes the backend as "scalable", but **no measurable targets** (users, throughput, latency, availability) have been given. None are assumed.

## Excluded features

Not part of the initial release. Adding any of them needs explicit approval.

- Channels, invite links, join requests, group rename or avatar, more than one admin, handing over admin by choice, deleting a group, membership system messages.
- Real-time delivery: WebSockets, server-sent events, push notifications.
- Direct client access to Firestore (including client-side listeners).
- Attachments, images, files, voice or video.
- Editing, deleting, reacting to or replying to messages.
- Typing indicators, online presence, unread counts, delivery receipts.
- Message or user search, contact lists, user directory.
- Blocking, reporting, moderation.
- End-to-end encryption.
- Logout from all devices, immediate access-token revocation, password reset, email verification, social login, application-wide roles or admin features.
- Profile editing and account deletion.
- Redis, caching layers, message queues, microservices, Docker.

### Known limitation

`POST /chat/create` takes the other user's ID (D-026, Approved). No in-scope endpoint lets a user discover that ID; clients obtain it outside these APIs. A user's own ID is returned by the register and login endpoints (D-012).
