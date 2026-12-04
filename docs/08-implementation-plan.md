# 08. Implementation Plan

Phases run in order. Each one ends with: verification, checklist and documentation updates, review, explicit approval, then one commit. No phase starts automatically. Task-level items are in the [checklist](09-implementation-checklist.md).

From Phase 1 on, every phase's completion also requires `npm run build`, `npm run lint`, `npm run typecheck` (from Phase 4) and all existing tests to pass.

## Phase 0: Documentation and planning

- **Objective:** agree what will be built and how.
- **Scope:** `CLAUDE.md`, `README.md`, `docs/`. No application code.
- **Dependencies:** none.
- **Deliverables:** the documentation set and decisions log.
- **Completion criteria:** documents reviewed for consistency; owner has approved or rejected the decisions needed for Phase 1; approved commit made.
- **Testing:** none; check links and cross-document consistency.

## Phase 1: NestJS project initialization

- **Objective:** an empty, strict, runnable NestJS application that behaves the same on both systems.
- **Scope:** CommonJS NestJS 12 scaffold, TypeScript 6 strict, Jest, linting and formatting, configuration validation, global validation pipe and exception filter, Swagger bootstrap, cross-platform npm scripts, `.env.example`, `.node-version`, `.npmrc`, `.gitattributes`, `.gitignore` additions.
- **Dependencies:** D-007, D-008, D-009, D-020 decided.
- **Deliverables:** application that starts and serves Swagger; sample unit and e2e tests; no database or Firebase connection.
- **Completion criteria:** `npm ci`, build, lint, unit and e2e tests succeed on Manjaro; startup fails clearly on invalid configuration; Windows recorded as not yet verified (it is verified by Phase 7).
- **Testing:** configuration validation unit tests; one Supertest smoke test; confirm Jest loads the ESM Nest packages.
- **Caution:** the repository already has `README.md`, `.gitignore` and `docs/`. Scaffold into a temporary directory and merge, so nothing is overwritten.

## Phase 2: PostgreSQL entities, relationships and migrations

- **Objective:** the schema in [database design](03-database-design.md).
- **Scope:** TypeORM setup, `User`, `Chat`, `ChatMember`, `RefreshToken`, CLI data source, initial migration, migration scripts.
- **Dependencies:** Phase 1; D-010, D-011, D-021, D-022, D-027 to D-030; local PostgreSQL.
- **Deliverables:** entities and a reviewed migration.
- **Completion criteria:** run → revert → run succeeds on an empty database; `synchronize` is false; generating again produces no changes.
- **Testing:** integration tests for unique and check constraints, foreign keys, the membership primary key and the single-admin index.

## Phase 3: Authentication and user management

- **Objective:** users can register, log in and call protected routes.
- **Scope:** `users` and `auth` modules, password hashing, register, login, refresh, logout, JWT strategy, global guard, current-user decorator.
- **Dependencies:** Phase 2; D-012, D-013, D-025, D-030, D-031.
- **Deliverables:** register, login, refresh and logout endpoints; protected-by-default routing.
- **Completion criteria:** behaviour matches the [API specification](05-api-specification.md#authentication-endpoints-approved-d-012-d-030); no password data in any response or log.
- **Testing:** unit tests for the auth service; e2e for success, duplicate email, bad credentials, and missing, expired and tampered tokens; refresh rotation, reuse detection, concurrent refresh and logout.

## Phase 4: Chat management (direct, self and group)

- **Objective:** create, list and manage chats with correct authorization.
- **Scope:** `chats` module, `POST /chat/create` for all types, membership service and guard, group member endpoints, `user-chats` module with `GET /user/:userId/chats` returning PostgreSQL data (`lastMessage` and `participantLastSeenAt` are `null`), 503 when PostgreSQL is unavailable, and a `typecheck` script.
- **Dependencies:** Phase 3; D-011, D-014, D-019, D-020, D-026 to D-029.
- **Deliverables:** APIs 1 and 6 and the three group member endpoints.
- **Completion criteria:** one direct chat per pair and one self chat per user even under concurrent requests; never more than 100 members or one admin; users see only their own chats.
- **Testing:** unit tests for creation, admin and leave rules; integration tests for concurrent creation and concurrent member changes; e2e for validation and authorization failures.

## Phase 5: Firestore messaging

- **Objective:** send and list messages.
- **Scope:** `firebase` module, `messaging` module, APIs 2 and 3, history visibility (D-029), membership guard on both, `lastMessage` in the chat list (`lastSeen` stays an empty list in the message response until Phase 6), Firestore emulator setup for tests.
- **Dependencies:** Phase 4; D-015, D-018, D-019, D-022, D-023, D-024, D-029, D-032, D-033; Firebase project details from the owner; Java 21+.
- **Deliverables:** APIs 2 and 3.
- **Completion criteria:** ordering and pagination behave as designed; non-members get 404; a manual check against the real project succeeds (with approval, using clearly identifiable test data).
- **Testing:** unit tests with a mocked store; integration and e2e against the emulator, including page boundaries, cross-chat cursor rejection and history hidden from members added later.

## Phase 6: Read receipts and last seen

- **Objective:** complete the six APIs.
- **Scope:** APIs 4 and 5; `readBy` and `lastSeen` in message list; `participantLastSeenAt` in chat list; hidden messages cannot be marked read; only current members in `lastSeen`.
- **Dependencies:** Phase 5; D-016, D-017, D-029, D-034.
- **Deliverables:** APIs 4 and 5 and the completed read responses.
- **Completion criteria:** idempotent read receipts; sender cannot self-mark; last seen set only for the caller.
- **Testing:** emulator integration tests for read receipts (including a full group at once) and overwrite behaviour; e2e authorization tests.

## Phase 7: Testing and quality assurance

- **Objective:** close gaps across the whole system.
- **Scope:** coverage review, full authorization matrix, edge cases, error responses, log review, dependency audit, verification on both operating systems.
- **Dependencies:** Phases 1 to 6.
- **Deliverables:** added tests, fixes, recorded results.
- **Completion criteria:** all suites pass from a clean clone on Manjaro and Windows; coverage goals met or exceptions explained; no known high-severity security issue.
- **Testing:** the whole [testing strategy](10-testing-strategy.md).

## Phase 8: Final code review and documentation

- **Objective:** code and documents agree and the project is handover-ready.
- **Scope:** code review, removal of dead code, README and setup instructions tested from scratch, Swagger accuracy, decisions log closed out.
- **Dependencies:** Phase 7; D-036, D-037.
- **Deliverables:** reviewed codebase, updated documentation.
- **Completion criteria:** a new developer can set up and run the project from the docs alone; no document contradicts the code.
- **Testing:** full regression run; follow the setup guide on a clean environment.
