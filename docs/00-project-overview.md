# 00. Project Overview

## Status labels used in these documents

- **Confirmed**: stated by the project owner in the project brief.
- **Approved (D-0xx)**: a recommendation the owner has approved, recorded in the [decisions log](decisions-log.md).
- **Proposed (D-0xx)**: a recommendation awaiting approval, recorded in the [decisions log](decisions-log.md).

## Objectives

1. Provide an HTTP API for private conversations: direct (two users), self (one user) and group.
2. Keep identity, chat structure and authorization in PostgreSQL, where relational constraints can guarantee them.
3. Keep high-volume conversation data (messages, read receipts, last seen) in Firestore.
4. Ensure no user can read or write a chat they do not belong to.
5. Keep the codebase small, strictly typed, tested and understandable.
6. Develop identically on Manjaro Linux and Windows.

## Technology stack

**Confirmed:** Node.js, NestJS, TypeScript (strict mode), PostgreSQL, TypeORM, Firebase Admin SDK (Firestore), JWT authentication with Passport, class-validator, class-transformer, Swagger, Jest, Supertest, npm.

**Approved versions (D-007, D-008).** Checked against the npm registry and release pages on 2026-12-04.

| Component | Version | Latest seen | Why this line |
| --- | --- | --- | --- |
| Node.js | 26.x (Active LTS) | 26.14.0 | Newest LTS; Jest needs ≥ 24.9 to load Nest 12 |
| npm | the version bundled with Node 26 (11.x) | 12.2.3 | Identical on both operating systems without a global upgrade |
| NestJS | 12.x, CommonJS project | @nestjs/core 12.6.3 | Current major; CommonJS projects keep Jest |
| TypeScript | **6.0.x** | 7.0.2 | `ts-jest`, `typescript-eslint`, `@nestjs/swagger` and the Nest CLI do not support 7.0 |
| TypeORM | 1.x | 1.1.4 | Current major |
| pg | 8.x | 8.23.1 | PostgreSQL driver |
| firebase-admin | 14.x (modular imports only) | 14.5.1 | Current major; needs Node ≥ 22 |
| Jest / ts-jest | 30.x / 29.x | 30.5.2 / 29.4.15 | Current |
| Supertest | 7.x | 7.3.2 | Current |
| PostgreSQL | 18.x | 19.0 | Manjaro's repository ships 18; 19 was released in November 2026 |

Supporting packages the confirmed stack implies: `@nestjs/config`, `@nestjs/typeorm`, `@nestjs/passport`, `@nestjs/jwt`, `passport`, `passport-jwt`, `@nestjs/swagger`. Security uses `@nestjs/throttler` and `helmet` (**Approved**, D-025). Password hashing adds `argon2` (**Approved**, D-012).

## Scope

In scope for the initial release:

- User accounts, JWT access tokens, refresh tokens and logout.
- Direct chats, a personal chat with oneself, and groups of up to 100 members (D-027).
- Admin-managed group membership (D-028).
- Sending and listing text messages with stable ordering.
- Marking messages as read.
- Recording when a user last saw a chat.
- Listing a user's chats.
- Swagger documentation and automated tests.

Out of scope: see "Excluded features" in [requirements](01-requirements.md#excluded-features).

## Main responsibilities

| Part | Responsible for |
| --- | --- |
| NestJS API | Authentication, authorization, validation, business rules; the only client-facing entry point |
| PostgreSQL | Users, chats, chat members, refresh tokens. Source of truth for membership and authorization (**Confirmed**) |
| Firestore | Messages, read receipts, last seen (**Confirmed**). Never used to decide access |

## Initial development boundaries

- Work proceeds phase by phase ([implementation plan](08-implementation-plan.md)); each phase needs approval before the next starts.
- The existing Firebase project and Firestore database are used as they are; they are not recreated (**Confirmed**).
- No Docker, Redis, WebSockets or microservices.
- No deployment, CI pipeline or hosting work is planned yet. These need a separate decision.
