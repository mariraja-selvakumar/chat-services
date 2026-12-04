# 10. Testing Strategy

**Confirmed:** Jest and Supertest. The levels, environments and goals below are **Approved (D-022)**.

## Levels

| Level | Files | Uses | Verifies |
| --- | --- | --- | --- |
| Unit | `src/**/*.spec.ts` | Mocked repositories and stores | Business rules, guards, mapping |
| Integration | `test/integration/**/*.int-spec.ts` | Real PostgreSQL, Firestore emulator | Queries, constraints, migrations, transactions |
| End-to-end | `test/e2e/**/*.e2e-spec.ts` | Full app over HTTP with Supertest, real PostgreSQL and emulator | Routing, validation, auth, responses |

### Unit testing

- Build the unit with `Test.createTestingModule` and replace dependencies using `getRepositoryToken(Entity)` or the injection token.
- No network, database or Firebase.
- Do not unit test framework behaviour or trivial controllers.

### Integration testing

- PostgreSQL: database `chat_services_test` only. Build it by running migrations, never `synchronize`. Truncate tables between tests.
- The setup **refuses to run** unless the database name ends in `_test`.
- The schema suite drops the whole test schema before applying the migrations.
- Firestore: emulator only, project ID `demo-chat-services` (a `demo-` ID cannot reach real resources). Clear data between tests with the emulator's REST delete endpoint.
- The setup **refuses to run** unless `FIRESTORE_EMULATOR_HOST` is set, and forces the project ID to `demo-chat-services` whatever `.env.test` says.
- Empty the emulator with `emptyFirestore()` from `test/setup/test-firestore.ts`.

### End-to-end testing

- Start the application the same way `main.ts` does. Put global pipes and filters in one shared setup function (or register them through providers) so tests cannot drift from production.
- Obtain tokens through the real register and login endpoints.
- Build the app with `createApp()` from `test/setup/create-app.ts`, and prepare the database with `test/setup/test-database.ts`.
- Rate limits apply in tests too. Override `ThrottlerGuard` in suites that call the auth endpoints often; `rate-limit.e2e-spec.ts` tests the real limits.
- Assert status **and** body shape.

```ts
await request(app.getHttpServer())
  .post('/chat/create')
  .set('Authorization', `Bearer ${tokenA}`)
  .send({ type: 'direct', participantId: userB.id })
  .expect(201);
```

## Jest configuration

- Jest 30 with `ts-jest`, `testEnvironment: node`. Unit: `jest.config.json`. Integration: `test/jest-int.json`. E2e: `test/jest-e2e.json`.
- Integration and e2e suites load `test/setup/require-test-database.ts`, which reads `.env.test` and stops the run unless `NODE_ENV` is `test` and `DB_NAME` ends in `_test`.
- Both load `reflect-metadata` through `setupFiles`, which decorator metadata needs outside the running app.
- Nest 12 packages are ESM-only, so Jest needs Node 24.9+ **and** the `--experimental-vm-modules` flag (verified in Phase 1: without it the suite fails with "Must use import to load ES Module"). The scripts pass it without shell variable syntax:

  ```json
  "test": "node --experimental-vm-modules node_modules/jest/bin/jest.js --config jest.config.json"
  ```

  Node prints an `ExperimentalWarning` for this. Do not switch test runners without a decision.
- `.env.test` needs `JWT_SECRET` as well as the database variables.
- `ts-jest` does not report every type error, so `npm run typecheck` checks source and tests.
- `AppModule` reads configuration when it is imported. In e2e tests, override providers instead of changing `process.env` afterwards.
- `ts-jest` requires TypeScript below 7.
- Integration and e2e suites share one database, so run them with `--runInBand`.
- Close the app and connections in `afterAll`; do not use `--forceExit` to hide leaks.

`test:int` and `test:e2e` start the emulator around Jest with `firebase emulators:exec`, which needs Java 21+ and port 8080 free. Arguments added after `npm run test:int --` go to Firebase, not Jest; to run one file, start `npm run emulator` in another terminal and run Jest directly with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`.

## Supertest

Use it against `app.getHttpServer()` without listening on a fixed port.

## Authentication testing

- Register: success, duplicate email (including different letter case), invalid fields, unknown fields.
- Login: success, wrong password and unknown email give the same response.
- Refresh: returns a new pair; the old token then fails; reusing it revokes the newest one too; expired and revoked tokens give 401; two concurrent refreshes yield at most one success.
- Logout: the session's refresh token stops working, other sessions continue, repeating it returns 204.
- Protected routes reject: no header, wrong scheme, malformed token, expired token, wrong secret, wrong issuer or audience, unsigned (`alg: none`).
- Responses never contain password fields.

## Authorization testing

Direct chat between A and B; C is an outsider:

| Request | A / B | C | No token |
| --- | --- | --- | --- |
| Send message | 201 | 404 | 401 |
| List messages | 200 | 404 | 401 |
| Mark read | 200 for recipient, 400 for sender | 404 | 401 |
| Update last seen | 200 | 404 | 401 |
| `GET /user/{A}/chats` | A: 200, B: 403 | 403 | 401 |

Group with admin A and member B; C is an outsider:

| Request | A (admin) | B (member) | C |
| --- | --- | --- | --- |
| List members | 200 | 200 | 404 |
| Add a member | 201 | 403 | 404 |
| Remove another member | 204 | 403 | 404 |
| Leave | 204 | 204 | 404 |

Also: C using their own chat ID with a message ID from the A–B chat gets 404; a removed member gets 404 on every chat route; member changes on a direct or self chat give 400.

## Edge cases

- Self chat: created once, returned on repeat, one member, messages and last seen work, marking your own message gives 400.
- Unknown participant creates nothing; the same pair in reverse order returns the same chat.
- Groups: missing name, 0 / 99 / 100 participant IDs, duplicates, caller listed, adding an existing member, adding the 101st.
- Admin leaves and the longest-standing member is promoted; last member leaves.
- Concurrent adds never exceed 100; concurrent leave and add keep exactly one admin.
- A member added later cannot list, page to or mark earlier messages; founding members see the first message; a re-added member sees only from the re-add.
- Two simultaneous create requests produce one chat.
- Malformed UUIDs and message IDs return 400, never 500.
- Content: empty, whitespace only, exactly 4000, 4001, emoji and other multi-byte text, wrong type.
- Pagination: empty chat, fewer than `limit`, exactly `limit`, `limit + 1`, `limit` 0 / 101 / non-numeric, unknown `before`.
- Several messages sent concurrently list in a stable order with no gaps or repeats across pages.
- Marking read twice keeps the first time.
- Chat list for a user with no chats, and for chats with no messages.
- Firestore unavailable returns 503 without internal details.

The whole matrix is in `test/e2e/authorization.e2e-spec.ts`. It also reads the routes from the application, so a new route fails the suite until it is listed there. Malformed and hostile requests are in `test/e2e/hardening.e2e-spec.ts`. `test/e2e/openapi.e2e-spec.ts` holds the status codes, authentication and parameter formats that Swagger must show.

## Coverage goals

Meaningful coverage over a number. Approved floor: 80% lines and branches for services and guards. Every API has at least one success e2e test and one test per documented error.

## Recorded results (Phases 7 and 8, 2026-12-04, Manjaro)

| Check | Result |
| --- | --- |
| Unit tests | 162 pass |
| Integration tests | 74 pass |
| End-to-end tests | 288 pass |
| Coverage of all source, three levels combined | 97.8% lines, 84.3% branches |
| Services and guards | 100% lines; branches 81.8% to 93.8%, with one exception |
| `npm audit` | Runtime dependencies: none. Development tools: 29 moderate, no high (D-035) |
| Log review of the built app | No passwords, tokens, secrets, emails, names or message text |
| Windows | **Not run** |

- **Exception:** `last-seen.service.ts` shows 75% branch coverage. Its only uncovered branches are the type checks the compiler generates for constructor parameters; it has none of its own that are untested.
- Coverage was combined from the three runs with a one-off script; `npm run test:cov` covers unit tests only.
- `main.ts` and `database/data-source.ts` show no coverage because tests do not start the process or the migration CLI. Starting the app and running the migrations were checked by hand.
- The 29 moderate findings are in `glob`, `minimatch`, `uuid` and `@opentelemetry/core`, and packages depending on them, all under `firebase-tools`. The suggested fix is a downgrade of `firebase-tools`, so they are left.
- No load or performance testing: no targets have been given.

## Running

Commands are listed in [development setup](06-development-setup.md#running-tests). Run them on both operating systems before Phase 7 is complete. There is no CI pipeline yet, so results are reported manually.
