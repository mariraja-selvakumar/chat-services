# Decisions Log

Status values: **Proposed**, **Approved**, **Rejected**. Only the project owner approves or rejects. Do not delete entries; supersede them with a new one.

## Index

| ID | Title | Status | Needed by |
| --- | --- | --- | --- |
| D-001 | Technology stack | Approved | |
| D-002 | Data ownership between PostgreSQL and Firestore | Approved | |
| D-003 | 1:1 chat as initial scope (superseded by D-027) | Approved | |
| D-004 | Single-branch Git workflow | Approved | |
| D-005 | Cross-platform development practices | Approved | |
| D-006 | Primary branch name | Approved | |
| D-007 | Runtime versions and version manager | Approved | Phase 1 |
| D-008 | Framework toolchain | Approved | Phase 1 |
| D-009 | Module structure | Approved | Phase 1 |
| D-010 | PostgreSQL schema | Approved | Phase 2 |
| D-011 | One chat per pair | Approved | Phase 2 |
| D-012 | Registration, login, password hashing | Approved | Phase 3 |
| D-013 | JWT design | Approved | Phase 3 |
| D-014 | Authorization responses | Approved | Phase 4 |
| D-015 | Firestore layout and timestamps | Approved | Phase 5 |
| D-016 | Read receipts | Approved | Phase 6 |
| D-017 | Last seen | Approved | Phase 6 |
| D-018 | Message pagination | Approved | Phase 5 |
| D-019 | Chat list content | Approved | Phase 4 |
| D-020 | API conventions and limits | Approved | Phase 1 |
| D-021 | Migration approach | Approved | Phase 2 |
| D-022 | Test environments | Approved | Phase 2 |
| D-023 | Firebase credentials for development | Approved | Phase 5 |
| D-024 | Firestore Security Rules | Approved | Phase 5 |
| D-025 | Rate limiting and security headers | Approved | Phase 3 |
| D-026 | Identifying the other participant | Approved | |
| D-027 | Direct, self and group chats | Approved | Phase 2 |
| D-028 | Group membership management | Approved | Phase 4 |
| D-029 | Message history for added members | Approved | Phase 5 |
| D-030 | Refresh tokens and logout | Approved | Phase 3 |
| D-031 | Rate limit endpoints and values | Approved | Phase 3 |
| D-032 | firebase-tools on Node 26 | Approved | Phase 5 |
| D-033 | Time limit for Firestore calls | Approved | Phase 5 |
| D-034 | Marking read without a transaction | Approved | Phase 6 |
| D-035 | tar 8 for the development tools | Approved | Phase 7 |
| D-036 | Unknown query parameters | Approved | Phase 8 |
| D-037 | Limits on the number of properties and items | Approved | Phase 8 |

## Approved (stated in the project brief)

### D-001: Technology stack
- **Date:** 2026-12-04
- **Context:** The brief names the stack.
- **Decision:** Node.js, NestJS, strict TypeScript, PostgreSQL, TypeORM, Firebase Admin SDK (Firestore), JWT with Passport, class-validator, class-transformer, Swagger, Jest, Supertest, npm.
- **Reasoning:** Owner's requirement.
- **Alternatives considered:** None; given.
- **Status:** Approved

### D-002: Data ownership
- **Date:** 2026-12-04
- **Context:** Two data stores.
- **Decision:** PostgreSQL holds users, chats and members and is the source of truth for membership and authorization. Firestore holds messages, read receipts and last seen.
- **Reasoning:** Relational constraints for identity and access; document storage for conversation data.
- **Alternatives considered:** None; given.
- **Status:** Approved

### D-003: Initial scope is 1:1 chat
- **Date:** 2026-12-04
- **Context:** Scope control.
- **Decision:** Only 1:1 chats.
- **Reasoning:** Owner's requirement.
- **Alternatives considered:** Group chat (excluded).
- **Status:** Approved
- **Superseded by:** D-027 (owner added self and group chats)

### D-004: Git workflow
- **Date:** 2026-12-04
- **Context:** Owner wants a simple workflow.
- **Decision:** Commit approved phases directly to the primary branch; no feature branches or pull requests; commit and push only with explicit approval; single-line commit messages; no AI attribution or co-author lines in commit messages or anywhere else.
- **Reasoning:** Owner's requirement.
- **Alternatives considered:** Feature branches with pull requests (excluded).
- **Status:** Approved

### D-005: Cross-platform practices
- **Date:** 2026-12-04
- **Context:** Development on Manjaro Linux and Windows.
- **Decision:** Same Node major, npm, cross-platform scripts, configuration outside Git with `.env.example`, Application Default Credentials where appropriate, use the existing Firebase project.
- **Reasoning:** Owner's requirement.
- **Alternatives considered:** Containers (Docker excluded).
- **Status:** Approved

## Approved (confirmed during Phase 0 review)

### D-006: Primary branch name
- **Date:** 2026-12-04
- **Context:** The brief refers to a `main` branch, but the repository has only `master` (local and `origin`).
- **Decision:** Keep `master` as the single working branch.
- **Reasoning:** Owner's choice; no rename or change to the GitHub default branch is needed.
- **Alternatives considered:** Rename `master` to `main` (declined by the owner).
- **Status:** Approved

### D-007: Runtime versions
- **Date:** 2026-12-04
- **Context:** Both systems need the same versions. Manjaro is rolling release.
- **Decision:** Node.js 26 LTS managed with fnm, `.node-version` file, bundled npm, PostgreSQL 18.
- **Reasoning:** Node 26 is the Active LTS. fnm runs on both systems. Manjaro ships PostgreSQL 18, and Windows can install the same major. `.node-version` avoids a common global-ignore rule for `.nvmrc`.
- **Alternatives considered:** Node 24 (Maintenance LTS); system packages; nvm plus nvm-windows (two tools); npm 12 installed globally; PostgreSQL 19 (just released, not yet in Manjaro's repository).
- **Status:** Approved

### D-008: Framework toolchain
- **Date:** 2026-12-04
- **Context:** NestJS 12 ships ESM-only packages and defaults ESM projects to Vitest. TypeScript 7 lacks the API several tools need. Jest is required.
- **Decision:** NestJS 12 as a CommonJS project, Jest 30 with ts-jest, TypeScript 6.0.x, TypeORM 1.x, firebase-admin 14, oxlint and Prettier.
- **Reasoning:** Keeps the required Jest on current framework versions. oxlint is the Nest 12 scaffold default.
- **Alternatives considered:** NestJS 11 (older major); ESM with Vitest (conflicts with the Jest requirement); ESLint with typescript-eslint (more type-aware rules, more dependencies).
- **Status:** Approved

### D-009: Module structure
- **Date:** 2026-12-04
- **Context:** Need clear boundaries without cycles.
- **Decision:** Modular monolith as described in [system architecture](02-system-architecture.md#modules); TypeORM repositories used directly; Firestore behind store classes; stateless API.
- **Reasoning:** Small, testable, no circular dependencies.
- **Alternatives considered:** Hexagonal or CQRS layering (overengineering); one module per endpoint.
- **Status:** Approved

### D-010: PostgreSQL schema
- **Date:** 2026-12-04
- **Context:** Columns are not specified.
- **Decision:** Schema in [database design](03-database-design.md): UUID keys, lowercased unique email, composite membership key, minimal columns.
- **Reasoning:** Only what requirements need.
- **Alternatives considered:** Integer keys (enumerable); UUIDv7 (more setup, no current need); username login.
- **Status:** Approved

### D-011: One chat per pair
- **Date:** 2026-12-04
- **Context:** Duplicate 1:1 chats must be prevented, including under concurrency.
- **Decision:** Unique `direct_key` on `chats`; create is find-or-create (201 new, 200 existing); no self-chat; two members fixed at creation.
- **Reasoning:** The database enforces uniqueness; clients can retry safely.
- **Alternatives considered:** Application check only (racy); two user columns on `chats` (duplicates `chat_members`); 409 on duplicate.
- **Status:** Approved
- **Superseded by:** D-027, for the self-chat ban and fixed two-member rule only

### D-012: Registration, login, password hashing
- **Date:** 2026-12-04
- **Context:** The six APIs give no way to obtain a token.
- **Decision:** Add `POST /auth/register` and `POST /auth/login` with email and password, hashed with argon2id. Every other endpoint requires a token.
- **Reasoning:** Smallest usable authentication. argon2id is a current recommendation.
- **Alternatives considered:** Seeded users with login only; Firebase Authentication or another identity provider (differs from the Passport JWT requirement); bcrypt (72-byte limit); Node's built-in argon2 (check its stability status first).
- **Status:** Approved
- **Superseded by:** D-030, only for "every other endpoint requires a token": refresh and logout are also public

### D-013: JWT design
- **Date:** 2026-12-04
- **Context:** Token details are unspecified.
- **Decision:** HS256 access token, `sub` = user ID, 1 hour, issuer and audience checked, no refresh token or revocation, no database lookup during token validation. The caller's identity comes only from the token.
- **Reasoning:** One service issues and verifies, so a shared secret is enough.
- **Alternatives considered:** RS256/EdDSA; refresh tokens; per-request user lookup.
- **Status:** Approved
- **Superseded by:** D-030, for the 1-hour lifetime and absence of refresh tokens

### D-014: Authorization responses
- **Date:** 2026-12-04
- **Context:** How to reject unauthorised access.
- **Decision:** Non-members receive 404; requesting another user's chat list receives 403.
- **Reasoning:** Does not reveal which chats exist. For the user route the ID is the caller's own claim, so 403 is clearer.
- **Alternatives considered:** 403 for non-members.
- **Status:** Approved

### D-015: Firestore layout
- **Date:** 2026-12-04
- **Context:** Collections are unspecified.
- **Decision:** `chats/{chatId}` with `messages` and `lastSeen` subcollections; server timestamps.
- **Reasoning:** Scopes every document to an authorised chat.
- **Alternatives considered:** Top-level `messages` collection with a `chatId` filter (needs a composite index, weaker scoping); client timestamps.
- **Status:** Approved

### D-016: Read receipts
- **Date:** 2026-12-04
- **Context:** Storage and semantics.
- **Decision:** `readBy` map on the message; per message; first read time kept; sender excluded; returned with each listed message.
- **Reasoning:** At most one reader in 1:1, and no extra reads when listing.
- **Alternatives considered:** Receipt subcollection; a "read up to" pointer per user.
- **Status:** Approved
- **Superseded by:** D-028, for the assumption of a single reader; the behaviour is unchanged. D-034 for overlapping calls by one reader

### D-017: Last seen
- **Date:** 2026-12-04
- **Context:** "Last seen" is not defined, and no endpoint reads it.
- **Decision:** Per user per chat, server time, empty request body, returned in the message and chat lists.
- **Reasoning:** Matches the chat-scoped endpoint without adding APIs.
- **Alternatives considered:** Application-wide presence; client sends the last seen message ID.
- **Status:** Approved

### D-018: Message pagination
- **Date:** 2026-12-04
- **Context:** Only `limit` is specified.
- **Decision:** Default 50, maximum 100, newest first, `before=<messageId>` cursor, `nextCursor` in the response.
- **Reasoning:** Without a cursor, older messages are unreachable.
- **Alternatives considered:** `limit` only; offsets; timestamp cursors (precision loss).
- **Status:** Approved

### D-019: Chat list content
- **Date:** 2026-12-04
- **Context:** A chat list normally shows recent activity, which lives in Firestore.
- **Decision:** Keep a `lastMessage` summary on the Firestore chat document, written in the same batch as the message; batch-read it and sort in the API; no pagination initially.
- **Reasoning:** No dual write to PostgreSQL and no per-chat query.
- **Alternatives considered:** `last_message_at` in PostgreSQL (dual write, but enables database pagination); query each chat's newest message; return PostgreSQL data only.
- **Status:** Approved

### D-020: API conventions and limits
- **Date:** 2026-12-04
- **Context:** Formats and limits are unspecified.
- **Decision:** No prefix or envelope; Nest error shape; unknown properties rejected; text messages of 1 to 4000 characters; no edit or delete; status codes as in the [API specification](05-api-specification.md).
- **Reasoning:** Framework defaults and the confirmed paths.
- **Alternatives considered:** `/api/v1` prefix; response envelope.
- **Status:** Approved
- **Superseded by:** D-036, for which unknown query properties are rejected

### D-021: Migration approach
- **Date:** 2026-12-04
- **Context:** `synchronize` must never run in production.
- **Decision:** `synchronize: false` everywhere; explicit migration command; run from compiled output.
- **Reasoning:** Development behaves like production, with no `ts-node` dependency.
- **Alternatives considered:** `synchronize` in development; `migrationsRun` at startup; ts-node CLI.
- **Status:** Approved

### D-022: Test environments
- **Date:** 2026-12-04
- **Context:** Tests must not damage real data.
- **Decision:** Separate PostgreSQL test database; Firestore emulator with `firebase-tools` as a dev dependency (needs Java 21+); coverage floor of 80% for services and guards.
- **Reasoning:** Realistic, repeatable and the same version on both systems.
- **Alternatives considered:** Mocks only; a separate real Firebase test project; global `firebase-tools`; Testcontainers (needs Docker).
- **Status:** Approved

### D-023: Firebase credentials for development
- **Date:** 2026-12-04
- **Context:** ADC is preferred; a key file or user login can supply it.
- **Decision:** `applicationDefault()` in code; per-developer key for a least-privilege service account stored outside the repository; `gcloud` user login as an alternative.
- **Reasoning:** Same code path everywhere, limited damage if a key leaks.
- **Alternatives considered:** gcloud login as the only method (no key file, but extra tool); default Admin service account (broad access); key contents in environment variables.
- **Status:** Approved

### D-024: Firestore Security Rules
- **Date:** 2026-12-04
- **Context:** Only the backend should access Firestore.
- **Decision:** Deny all client access.
- **Reasoning:** The Admin SDK is unaffected; direct access is closed.
- **Alternatives considered:** Per-member rules (requires Firebase Auth and duplicates membership).
- **Status:** Approved

### D-025: Rate limiting and security headers
- **Date:** 2026-12-04
- **Context:** Public auth endpoints invite password guessing. Neither package is in the listed stack.
- **Decision:** Add `@nestjs/throttler` on register and login, and `helmet`, in Phase 3.
- **Reasoning:** Cheap, common protection. In-memory limits apply per instance only.
- **Alternatives considered:** Leave it to a reverse proxy; do nothing initially.
- **Status:** Approved
- **Superseded by:** D-031, for which endpoints are limited

### D-026: Identifying the other participant
- **Date:** 2026-12-04
- **Context:** `POST /chat/create` needs to name the other user, and none of the six APIs looks users up.
- **Decision:** The request identifies the other user by user ID (`participantId`). No lookup endpoint is added; clients obtain IDs outside these APIs.
- **Reasoning:** Owner's choice.
- **Alternatives considered:** Send the participant's email; add a lookup-by-email endpoint.
- **Status:** Approved

### D-027: Direct, self and group chats
- **Date:** 2026-12-04
- **Context:** The owner asked for chat with oneself and chats among more than two users.
- **Decision:** Types `direct` and `group`, chosen explicitly in `POST /chat/create`. A self chat is a direct chat with one's own ID: one per user. Duplicate direct chats are still prevented; groups are not deduplicated.
- **Reasoning:** Explicit type is unambiguous and allows a two-person group.
- **Alternatives considered:** Infer the type from the number of IDs; a separate `self` type.
- **Status:** Approved

### D-028: Group membership management
- **Date:** 2026-12-04
- **Context:** Groups need rules for changing members.
- **Decision:** Creator is the single admin; admin adds and removes; anyone can leave; the longest-standing member is promoted when the admin leaves. Name required (1 to 100); at most 100 members. Endpoints: list, add, remove. No rename. An empty group is kept but unreachable.
- **Reasoning:** Smallest manageable set; the cap keeps read receipts on the message.
- **Alternatives considered:** Fixed membership; any member can add; manual admin handover; 20 or 500+ member limits.
- **Status:** Approved

### D-029: Message history for added members
- **Date:** 2026-12-04
- **Context:** What a newly added member may read.
- **Decision:** Only messages from the time they were added; founding members see everything; removed members lose all access; re-adding starts a new boundary.
- **Reasoning:** Protects earlier conversation.
- **Alternatives considered:** Full history for everyone.
- **Status:** Approved

### D-030: Refresh tokens and logout
- **Date:** 2026-12-04
- **Context:** The owner asked for a refresh token to obtain new access tokens.
- **Decision:** Access token 15 minutes. Opaque refresh token, 7 days, restarting at each refresh, stored hashed in a new PostgreSQL table `refresh_tokens`, rotated on use, with reuse revoking the session. `POST /auth/refresh` and `POST /auth/logout` (current session only).
- **Reasoning:** Short access tokens limit damage; rotation detects theft. PostgreSQL ownership in D-002 is extended by this table.
- **Alternatives considered:** 1-hour access or 30-day refresh; absolute session limit; JWT refresh tokens; logout from all devices; no logout.
- **Status:** Approved

### D-031: Rate limit endpoints and values
- **Date:** 2026-12-04
- **Context:** D-025 did not cover `/auth/refresh`, which is also public, and set no values.
- **Decision:** Per minute, per client IP address and per endpoint: register 5, login 5, refresh 20. Logout is not limited. Over the limit returns 429.
- **Reasoning:** Slows password and token guessing without getting in the way of normal use.
- **Alternatives considered:** 10 / 10 / 60; values configurable through environment variables; limiting logout too; register and login only.
- **Status:** Approved

### D-032: firebase-tools on Node 26
- **Date:** 2026-12-04
- **Context:** `firebase-tools` (D-022) depends on `superstatic` 10, which does not allow Node 26, so installation fails with `engine-strict`.
- **Decision:** An npm `overrides` entry makes it use `superstatic` 11. `superstatic` serves Firebase Hosting, which is not used.
- **Reasoning:** Keeps the Node version check strict. Remove the override once `firebase-tools` accepts Node 26 itself.
- **Alternatives considered:** Turn off `engine-strict`; run the emulator without `firebase-tools`.
- **Status:** Approved

### D-033: Time limit for Firestore calls
- **Date:** 2026-12-04
- **Context:** With Firestore unreachable, the SDK kept requests waiting from 44 seconds to several minutes, and its timeout settings had no effect.
- **Decision:** The application stops waiting after 10 seconds and answers 503, for reads and sends alike.
- **Reasoning:** A request should fail in a predictable time. The accepted cost: the work is not cancelled, so a send that returned 503 may still be saved later, and retrying it may create a duplicate.
- **Alternatives considered:** Limit reads only; no limit.
- **Status:** Approved

### D-034: Marking read without a transaction
- **Date:** 2026-12-04
- **Context:** The design marked a message read inside a transaction. On the emulator, 2 simultaneous readers took 3.5 seconds, and with 20 or more some requests hit the 10-second limit.
- **Decision:** No transaction. Check the message, then write only the reader's own `readBy` entry; an existing entry is kept.
- **Reasoning:** Readers cannot overwrite one another, and the fields checked first never change. On the emulator, 99 simultaneous readers took under 0.3 seconds with none lost. The accepted exception to "first read time kept": if one user's calls overlap, the later time may replace the earlier by the time between them.
- **Alternatives considered:** Keep the transaction; one receipt document per reader.
- **Status:** Approved

### D-035: tar 8 for the development tools
- **Date:** 2026-12-04
- **Context:** `npm audit` reported a high-severity issue in `tar`, which `firebase-tools` (D-022) pulls in. Every 7.x release is affected and `firebase-tools` accepts only 7.x.
- **Decision:** An npm `overrides` entry makes it use `tar` 8.
- **Reasoning:** Clears the only high-severity finding. `tar` is not part of the running application. Tests pass, and creating and extracting an archive the way `firebase-tools` does works; its deploy commands themselves are not used or tested. Remove the override once `firebase-tools` accepts `tar` 8.
- **Alternatives considered:** Keep 7.x and record the finding as an exception.
- **Status:** Approved

### D-036: Unknown query parameters
- **Date:** 2026-12-04
- **Context:** D-020 says unknown properties are rejected, but only the message list reads the query string, so other routes ignore it.
- **Decision:** Unknown properties are rejected in request bodies and in the message list query. Other routes ignore query strings, and routes that read no body ignore one.
- **Reasoning:** No client behaviour changes, and harmless extras such as cache-busting parameters keep working.
- **Alternatives considered:** Reject unexpected query parameters on every route.
- **Status:** Approved

### D-037: Limits on the number of properties and items
- **Date:** 2026-12-04
- **Context:** One 99 kB request with about 11,000 made-up properties kept the server busy for about 100 ms and produced a 367 kB list of errors, also on a public endpoint without a rate limit.
- **Decision:** Before validation, refuse any object with more than 20 properties and any list with more than 100 items.
- **Reasoning:** No valid request comes near either limit; the largest is a group with 99 other members.
- **Alternatives considered:** Leave it to a proxy at deployment.
- **Status:** Approved

## Open questions

| # | Question | Blocks |
| --- | --- | --- |
| Q1 | What are the Firebase project ID, database ID and region, and is the database in Native mode? The owner has deferred this until after development | First use of the real project; the open Phase 5 items |

## Answered questions (2026-12-04)

| # | Question | Answer |
| --- | --- | --- |
| Q2 | Is the existing Firebase project already in use? | No. It is empty and used only for this service |
| Q3 | How is the other participant identified? | By user ID (D-026) |
| Q4 | Are there volume or latency targets? | None. No load testing for now |
| Q5 | Where will this be deployed? | Not decided; deployment stays out of scope |
| Q6 | When is Windows verified? | By Phase 7; development starts on Manjaro |
