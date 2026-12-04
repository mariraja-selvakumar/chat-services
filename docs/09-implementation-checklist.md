# 09. Implementation Checklist

Tick a box only when the item is done **and verified**. Phase details are in the [implementation plan](08-implementation-plan.md).

## Phase 0: Documentation and planning

- [x] Inspect repository, branch and working tree
- [x] Create `CLAUDE.md`, `README.md` content and the `docs/` set
- [x] Review documents for consistency and check internal links
- [x] Owner reviews the documentation
- [x] Owner decides D-006 (branch name: keep `master`)
- [x] Owner approves or rejects the decisions needed for Phase 1 (D-007, D-008, D-009, D-020)
- [x] Show changes, staged files and commit message; get approval
- [x] Commit Phase 0

## Phase 1: NestJS project initialization

- [x] Re-check versions in the overview
- [ ] Install fnm and Node 26 locally
- [x] Scaffold a CommonJS NestJS project in a temporary directory and merge it in
- [x] Pin TypeScript 6.0.x and enable strict options
- [x] Add `engines`, `.npmrc`, `.node-version`
- [x] Add `.gitattributes`
- [x] `.gitignore`: add `!package-lock.json` and Firebase key patterns
- [x] Configure lint and format with `no-explicit-any` as an error
- [x] Configure Jest, including loading ESM-only Nest packages
- [x] Add configuration module with startup validation
- [x] Add `.env.example`
- [x] Add global validation pipe, exception filter, shutdown hooks
- [x] Add Swagger behind `SWAGGER_ENABLED`
- [x] Add unit and e2e smoke tests
- [x] Verify `npm ci`, build, lint, tests on Manjaro
- [x] Record Windows as not yet verified (verified in Phase 7)
- [x] Confirm `git status` shows no ignored-but-needed or secret files
- [x] Update docs, get approval, commit

## Phase 2: PostgreSQL entities, relationships and migrations

- [ ] Create development and test databases on the local PostgreSQL (so far only in a temporary container)
- [x] Configure TypeORM with `synchronize: false`
- [x] Add `User`, `Chat`, `ChatMember`, `RefreshToken` entities
- [x] Add CLI data source and migration scripts
- [x] Add the `test:int` script and test-database safety check
- [x] Generate, review and edit the initial migration
- [x] Verify run → revert → run on an empty database
- [x] Verify no pending schema difference afterwards
- [x] Integration tests for constraints and keys
- [x] Build, lint, tests pass
- [x] Update docs, get approval, commit

## Phase 3: Authentication and user management

- [x] Users module and service
- [x] Password hashing with argon2id
- [x] `POST /auth/register`
- [x] `POST /auth/login`
- [x] `POST /auth/refresh` with rotation and reuse detection
- [x] `POST /auth/logout`
- [x] JWT strategy with pinned algorithm, issuer, audience, expiry
- [x] Global guard and `@Public()`
- [x] Current-user decorator
- [x] Rate limiting on register, login and refresh, and `helmet` (D-025, D-031)
- [x] Swagger bearer authentication
- [x] Unit and e2e tests, including token failure cases
- [x] Confirm no password data in responses or logs
- [x] Build, lint, tests pass
- [x] Update docs, get approval, commit

## Phase 4: Chat management (direct, self and group)

- [x] Chats module and membership service
- [x] `POST /chat/create` for direct and self chats, with transaction and `direct_key`
- [x] Handle concurrent creation
- [x] `POST /chat/create` for groups, with name and member limit
- [x] `ChatMemberGuard`, including UUID format check
- [x] `GET /chat/:chatId/members`
- [x] `POST /chat/:chatId/members` (admin only, history start set)
- [x] `DELETE /chat/:chatId/members/:userId` with leave and admin promotion
- [x] `GET /user/:userId/chats` (PostgreSQL data)
- [x] Return 503 when PostgreSQL is unavailable
- [x] Add the `typecheck` script
- [x] Unit, integration and e2e tests, including authorization failures
- [x] Build, lint, tests pass
- [x] Update docs, get approval, commit

## Phase 5: Firestore messaging

- [ ] Receive Firebase project details (Q1) and verify the project is empty
- [ ] Set up local credentials outside the repository
- [x] Add `FirebaseModule` using Application Default Credentials
- [x] Add emulator configuration and test scripts
- [x] Message store and service
- [x] `POST /chat/:chatId/message/send` with batched `lastMessage`
- [x] `GET /chat/:chatId/messages` with limit and cursor
- [x] Apply history visibility in the message list, cursor and chat list
- [x] Add `lastMessage` and activity ordering to the chat list
- [x] Limit Firestore calls to 10 seconds and answer 503 (D-033)
- [x] Unit, integration (emulator) and e2e tests
- [ ] Manual check against the real project, with approval
- [ ] Apply deny-all Firestore rules (D-024), after asking the owner
- [x] Build, lint, tests pass
- [ ] Update docs, get approval, commit

## Phase 6: Read receipts and last seen

- [x] `POST /chat/:chatId/message/:messageId/read` (no transaction, D-034)
- [x] Refuse read receipts on messages hidden from the caller
- [x] Return only current members in `lastSeen`
- [x] Message ID format validation
- [x] `POST /chat/:chatId/lastseen`
- [x] Return `lastSeen` in the message list
- [x] Return `participantLastSeenAt` in the chat list
- [x] Unit, integration and e2e tests
- [x] Build, lint, tests pass
- [x] Update docs, get approval, commit

## Phase 7: Testing and quality assurance

- [x] Review coverage against goals
- [x] Complete the authorization test matrix
- [x] Cover the listed edge cases
- [x] Review logs and error responses for leaks
- [x] Run `npm audit` and assess findings
- [x] Run all suites from a clean clone on Manjaro
- [ ] Run all suites from a clean clone on Windows
- [ ] Update docs, get approval, commit

## Phase 8: Final code review and documentation

- [x] Full code review
- [x] Remove dead code and unused dependencies
- [x] Check Swagger against the API specification
- [x] Follow the setup guide from scratch
- [x] Update README and all documents
- [x] Close out the decisions log and open questions (Q1 stays open: deferred by the owner)
- [x] Final build, lint and test run
- [x] Get approval and commit

## Remaining before release

Nothing here can be done from the development machine alone. The matching items above stay unticked until each is done.

1. **Firebase:** receive the project details (Q1), set up credentials, check against the real project, and apply the deny-all rules (D-024, needs approval). Also check what only the real service can show: many members reading one message, and behaviour during an outage.
2. **Windows:** run [Verifying on Windows](06-development-setup.md#verifying-on-windows).
3. **Local setup:** `fnm`, PostgreSQL and the databases on the owner's machine (Phases 1 and 2).
4. **Deployment** (out of scope so far): HTTPS, trusted proxy settings, production secrets and database roles ([security guidelines](11-security-guidelines.md)).
