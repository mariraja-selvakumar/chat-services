# 02. System Architecture

The use of NestJS, PostgreSQL, Firestore and Passport JWT is **Confirmed**. The structure below is **Approved (D-009)** unless another decision ID is given.

## Overview

```text
Client ──HTTPS + JWT──▶ NestJS API ──TypeORM──▶ PostgreSQL   (users, chats, chat_members, refresh_tokens)
                             │
                             └──Firebase Admin──▶ Firestore  (messages, read receipts, last seen)
```

One deployable application (a modular monolith). Clients never talk to PostgreSQL or Firestore directly.

## Modules

```text
src/
├── main.ts                 bootstrap and listen
├── app.setup.ts            helmet, Swagger and shutdown hooks, shared with e2e tests
├── app.module.ts           registers the global pipes and exception filter
├── config/                 environment loading and validation
├── database/               DatabaseModule, TypeORM options, entity list, CLI data source, migrations/
├── firebase/               FirebaseModule: initialises the Admin app, provides Firestore
├── common/                 current-user and public decorators, ID pipe, string rules, request shape pipe, Swagger decorators, exception filter
├── auth/                   RefreshToken entity, register, login, refresh, logout, JWT strategy and guard
├── users/                  User entity, UsersService
├── chats/                  Chat and ChatMember entities, create chat, group members, membership guard
├── messaging/              messages, read receipts, last seen (Firestore)
└── user-chats/             GET /user/:userId/chats, combining chats + messaging data
```

Dependency direction, with no cycles and no `forwardRef`:

| Module | May depend on |
| --- | --- |
| auth | users, database, config |
| users | database |
| chats | users, database |
| messaging | chats, firebase |
| user-chats | chats, messaging |

`user-chats` exists so that `chats` never depends on `messaging`.

## Layers and responsibilities

| Layer | Does | Does not |
| --- | --- | --- |
| Controller | Routes, binds DTOs and the current user, sets status codes, Swagger decorators | Business rules, database or Firestore calls |
| Guard | Authentication; chat membership (by calling `ChatsService`) | Business logic of its own |
| DTO + `ValidationPipe` | Shape and format validation | Rules that need data |
| Service | Business rules, orchestration across stores, HTTP exceptions | HTTP request or response objects |
| TypeORM `Repository<Entity>` | PostgreSQL access, injected directly into services | No custom repository layer on top |
| Firestore store classes (in `messaging/`) | All Firestore reads and writes, converting documents to typed objects | Authorization decisions |

## PostgreSQL and Firestore integration

- **PostgreSQL decides, Firestore stores.** Every chat-scoped request verifies membership in PostgreSQL before any Firestore call.
- Firestore holds only references (`chatId`, `senderId`) to PostgreSQL IDs. It never holds the member list.
- There is no distributed transaction. The design avoids needing one:
  - Creating a chat writes only to PostgreSQL. Firestore documents appear when first needed.
  - Sending, reading and last seen write only to Firestore, after a PostgreSQL membership read.
  - Group membership can change (D-028). A member removed between the check and the Firestore call may complete that one in-flight request. This narrow window is accepted.
- Membership changes are single PostgreSQL transactions that lock the chat row, so the member limit and the single admin hold under concurrency.
- Because Firestore does not know membership, the API filters its data with PostgreSQL facts: history start per member (D-029) and current members for `lastSeen`.

## Request lifecycle

NestJS runs, in order: middleware → guards → interceptors → pipes → controller → service → interceptors → exception filter (on error).

For `POST /chat/:chatId/message/send`:

1. `JwtAuthGuard` verifies the token and attaches `{ userId }`.
2. `ChatMemberGuard` checks that `chatId` is a well-formed UUID, then asks `ChatsService` for the user's membership (including the history start) and attaches it to the request.
3. `RequestShapePipe` refuses deeply nested input and names that `ValidationPipe` would let through, then `ValidationPipe` validates the body.
4. The controller calls `MessagesService.send(membership, dto)`.
5. The service writes through the Firestore store and returns a response object.
6. Any thrown error is turned into an HTTP response by Nest's exception handling.

**Guards run before pipes.** `ChatMemberGuard` receives the raw route parameter, so it must validate the format itself and return 400; otherwise a malformed ID reaches PostgreSQL and becomes a 500.

## Dependency injection

- Constructor injection only. Providers are singletons (default scope); no request-scoped providers.
- `User` and `RefreshToken` are registered with `TypeOrmModule.forFeature()` for `@InjectRepository()`. Services whose work needs transactions or queries across tables (`ChatsService`, `ChatMembersService`, `RefreshTokensService`) inject the `DataSource` instead; `Chat` and `ChatMember` are only used that way. All entities are listed in `src/database/entities.ts`.
- `chats` holds `ChatsService` (create, list, membership) and `ChatMembersService` (group members).
- `FirebaseModule` exposes Firestore behind an injection token (for example `FIRESTORE`) built by a factory that reads validated configuration. Tests override this token.
- Modules export only what others need.

## Authentication and authorization flow

Authentication (D-012, D-013, D-030):

1. `POST /auth/login` checks the password hash and issues a 15-minute signed JWT (`sub` = user ID) and an opaque refresh token stored hashed in PostgreSQL.
2. The client sends `Authorization: Bearer <accessToken>`, and calls `POST /auth/refresh` for a new pair when it expires (D-030).
3. A global guard backed by the Passport `jwt` strategy verifies signature, algorithm, expiry, issuer and audience. Routes marked `@Public()` are exempt. `AuthModule` registers it. Protected controllers add `@ApiBearerAuth()` so Swagger sends the token.

Authorization (D-014, D-028):

| Route family | Rule | Failure |
| --- | --- | --- |
| `/chat/:chatId/...` | `(chatId, userId)` exists in `chat_members` | 404 |
| Add a member; remove another member | Caller is the group admin | 403 |
| Member changes on a direct or self chat | Not allowed | 400 |
| `/user/:userId/chats` | `userId` equals the token's `sub` | 403 |
| `/chat/create` | Creator is the token's user; every participant must exist | 404 if a participant is unknown |

Authentication establishes who the caller is; membership is checked separately on every chat request and is never cached in the token.

## Exception handling

- Services throw NestJS HTTP exceptions (`NotFoundException`, `BadRequestException`, and so on) for expected failures.
- Expected database conflicts are translated at the point they occur, for example a unique violation (`23505`) during chat creation or registration.
- One global filter logs unexpected errors and returns a generic 500. Stack traces, SQL, Firestore paths and SDK messages never reach the client.
- Firestore calls are limited to 10 seconds (D-033; details in [Firestore design](04-firestore-design.md#time-limits-and-outages-d-033)).
- If PostgreSQL cannot be reached or drops the connection, the response is a generic 503 (`src/database/database-unavailable.ts`). New connections give up after 5 seconds. A server that stops answering on an open connection is not detected: there is no query timeout.
- Firestore "unavailable" and "deadline exceeded" errors are returned as 503.
- Error body format is defined in the [API specification](05-api-specification.md#errors).

## Cross-cutting

- **Configuration:** `@nestjs/config`, validated at startup with a class-validator schema (no extra validation library). The app refuses to start if a required value is missing. Variables are listed in [development setup](06-development-setup.md#environment-variables).
- **Logging:** Nest's built-in `Logger`; rules in [security guidelines](11-security-guidelines.md#logging-practices).
- **API docs:** Swagger UI at `/docs`, enabled by configuration and off by default in production.
- **State:** no in-memory session state, so instances are interchangeable (NFR-8).
