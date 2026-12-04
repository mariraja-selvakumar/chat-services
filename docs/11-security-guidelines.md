# 11. Security Guidelines

Rules not marked otherwise implement confirmed requirements. Specific choices cite their decision in the [decisions log](decisions-log.md).

## Password hashing (D-012)

- Hash with **argon2id** using the `argon2` package defaults (not weaker than current OWASP minimums).
- Never store, log, return or email plain passwords. No custom cryptography.
- Accept 8 to 128 characters; no forced composition rules.
- When the email is unknown at login, still perform a hash verification against a dummy hash so timing does not reveal which emails exist.

## JWT security (D-013, D-030)

- HS256 with a random secret of at least 32 bytes from `JWT_SECRET`; startup fails if it is missing or short.
- Verification pins the algorithm and checks `exp`, `iss` and `aud`. Never accept `none`.
- Payload holds only `sub` and standard claims. A JWT is readable by anyone holding it.
- Short lifetime (15 minutes). Accept access tokens only from the `Authorization` header.
- Access tokens cannot be revoked: a leaked one works until it expires. Rotating the secret invalidates all access tokens (not refresh tokens).

## Refresh tokens (D-030)

- At least 32 random bytes from `crypto.randomBytes`; opaque, not a JWT.
- Store only the SHA-256 hash. A fast hash is adequate because the token is high-entropy.
- Rotate on every use; reuse of a used token revokes the session.
- Rotation and revocation of one session are serialised by a database lock, so a revocation cannot miss a token being issued at the same moment.
- The 7-day period restarts at each refresh, so an active session has no absolute end.
- Send only in request bodies over HTTPS; never log them.
- To end every session in an incident, revoke the rows in `refresh_tokens`.

## Authentication and authorization

- Routes are protected by default; public routes are explicit.
- Identity comes from the verified token only. Never trust a `userId` or `senderId` supplied by the client.
- `/user/:userId/chats` requires `userId` to match the token (D-014).

## Chat membership verification

- Check `chat_members` in PostgreSQL on **every** chat-scoped request, before touching Firestore.
- Never decide membership from Firestore data, the token or a client claim.
- Return the same 404 for "no such chat" and "not a member" (D-014).
- Check the admin role in PostgreSQL for group member changes, inside the same transaction as the change.
- Apply each member's history start to every message read (D-029).
- Anyone can be added to a group by its admin without consent; there is no blocking feature.
- Message paths are always built under the authorised `chatId`.

## Input validation

- DTO validation with unknown properties rejected; all strings length-bounded.
- `RequestShapePipe` runs first: deep nesting would overflow the validator, property names inherited from `Object` would pass its unknown-property check, and thousands of properties would keep the server busy (D-037).
- A body that is not valid JSON gets a fixed message; the parser's own message quotes the request, which can contain a password.
- Validate path parameters, including inside guards (guards run before pipes).
- Message IDs must match `^[A-Za-z0-9]{20}$` before entering a Firestore path.
- Parameterised queries only.
- Message content is stored as plain text and is untrusted; **clients must escape it when displaying**.

## Environment secrets

- Secrets live in `.env` (local) or the host's secret store; never in code, docs, tests or commit messages.
- `.env.example` contains placeholders only.
- Use different secrets and databases per environment.
- Before every commit, review the staged files for secrets.
- If a secret is committed, rotate it immediately. Removing the commit is not enough.

## Firebase service account protection

- A key grants direct access that **bypasses Firestore rules**. Treat it as a production password.
- Keep it outside the repository; load it only through Application Default Credentials.
- Never paste it into chat, tickets or logs, and never share one key between developers.
- Prefer a dedicated account with only `roles/datastore.user` over the default Firebase Admin account (D-023).
- Delete unused keys. Revoke immediately if exposed.
- `.gitignore` ignores common key file names (such as `*firebase-adminsdk*.json` and `*service-account*.json`). This is only a safety net: a differently named key would not be ignored.

## Firestore access restrictions (D-024)

- Only the backend accesses Firestore.
- Security Rules deny all client reads and writes ([rules](04-firestore-design.md#security-and-access)). Changing them requires approval.
- Verify the existing project's current rules; open or test-mode rules would expose data to anyone with the public project configuration.

## Sensitive information handling

- Never return password hashes, internal errors, stack traces, SQL or SDK messages.
- Responses expose only what the [API specification](05-api-specification.md) lists. Another user's email is not returned.
- Message content is personal data. Do not copy real messages into tests, fixtures or bug reports.
- Messages are encrypted by the providers at rest and in transit, but are **not** end-to-end encrypted.

## Logging practices

Never log: passwords or hashes, access or refresh tokens or the `Authorization` header, secrets or key contents, connection strings, message content or previews, full request bodies.

May log: method, route, status, duration, user ID, chat ID, error type. Log authentication failures without the submitted password. Keep TypeORM query logging off where parameters could contain sensitive values.

## Database security

- The application connects as `chat_app`, never as the PostgreSQL superuser.
- Password authentication (`scram-sha-256`) for network connections; do not expose PostgreSQL to the internet.
- TLS with certificate verification for any non-local database (`DB_SSL=true`).
- `synchronize: false`; schema changes only through reviewed migrations.
- A production deployment should separate the migration role from the runtime role.

## Transport and abuse protection

- Production traffic must use HTTPS (terminated by the host or a proxy).
- CORS stays disabled until a browser client with a known origin exists.
- **Approved (D-025, D-031):** `@nestjs/throttler` limits register and login to 5 and refresh to 20 requests a minute per IP address; `helmet` sets security headers.
- Limits are held in memory, so each instance counts separately and a restart clears them.
- **Before deploying behind a reverse proxy,** configure which proxy to trust. Otherwise every client appears to have the proxy's IP address and shares one limit.
- Registration reveals whether an email exists (409). This is an accepted trade-off while there is no email verification.

## Dependencies

Keep the set small, commit the lockfile, run `npm audit` periodically, and review any install script before approving it.
