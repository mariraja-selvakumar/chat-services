# 03. Database Design (PostgreSQL)

**Confirmed:** PostgreSQL stores users, chats and chat members, and is the source of truth for membership and authorization.

**The columns and constraints below are Approved (D-010, D-011, D-027 to D-030).** `refresh_tokens` is an additional table (D-030).

## Relationships

```text
users 1 ──── * chat_members * ──── 1 chats
users 1 ──── * chats           (chats.created_by)
users 1 ──── * refresh_tokens
```

| Chat | Rows in `chat_members` |
| --- | --- |
| Direct | 2 |
| Self | 1 |
| Group | 0 to 100 (0 only after everyone has left) |

## users

| Column | Type | Constraints | Why |
| --- | --- | --- | --- |
| id | uuid | PK, default `gen_random_uuid()` | Not guessable or enumerable |
| email | varchar(254) | NOT NULL, UNIQUE, CHECK (`email = lower(email)`) | Login identifier; stored trimmed and lowercased |
| password_hash | varchar(255) | NOT NULL | argon2id encoded string; excluded from default selects |
| display_name | varchar(100) | NOT NULL | Shown to the other participant |
| created_at | timestamptz | NOT NULL, default `now()` | Audit |
| updated_at | timestamptz | NOT NULL, default `now()` | Audit |

Left out on purpose: phone, avatar, status, roles, soft delete (no requirement needs them).

## chats

| Column | Type | Constraints | Why |
| --- | --- | --- | --- |
| id | uuid | PK, default `gen_random_uuid()` | Also the Firestore chat document ID |
| type | varchar(10) | NOT NULL, CHECK in (`direct`, `group`) | A self chat is a `direct` chat with one member |
| name | varchar(100) | NULL | Groups only |
| direct_key | varchar(73) | NULL, UNIQUE | Direct chats only: the two IDs, lowercased, sorted, joined with `:` (self chat: own ID twice). One chat per pair, even under concurrency. PostgreSQL allows many NULLs, so groups are unaffected |
| created_by | uuid | NOT NULL, FK → users(id) ON DELETE RESTRICT | Records who started it (not who is admin now) |
| created_at | timestamptz | NOT NULL, default `now()` | Returned to clients. The chat list orders a chat without messages by the member's `joined_at` |

Table CHECK: a `direct` chat has `direct_key` and no `name`; a `group` has `name` and no `direct_key`.

Left out on purpose:

- `last_message_at`: would mean updating PostgreSQL after every Firestore write (a dual write). Latest-message data lives in Firestore (D-019).
- `updated_at`: nothing about a chat itself changes.

## chat_members

| Column | Type | Constraints | Why |
| --- | --- | --- | --- |
| chat_id | uuid | PK part, FK → chats(id) ON DELETE CASCADE | |
| user_id | uuid | PK part, FK → users(id) ON DELETE RESTRICT | |
| role | varchar(10) | NOT NULL, default `member`, CHECK in (`admin`, `member`) | `admin` is used by groups only |
| joined_at | timestamptz | NOT NULL, default `now()` | Chooses the next admin |
| history_from | timestamptz | NULL | NULL = full history (all founding members). Set only for members added later (D-029) |

Primary key `(chat_id, user_id)` makes duplicate membership impossible. Leaving or removal deletes the row; adding the person again creates a new row with a new `history_from`.

`history_from` is separate from `joined_at` so that founding members are never filtered: comparing a PostgreSQL clock with a Firestore timestamp could otherwise hide the first messages of a new chat.

## refresh_tokens (D-030)

| Column | Type | Constraints | Why |
| --- | --- | --- | --- |
| id | uuid | PK, default `gen_random_uuid()` | |
| user_id | uuid | NOT NULL, FK → users(id) ON DELETE CASCADE | Owner |
| session_id | uuid | NOT NULL | Same across rotations; revoked as a whole |
| token_hash | char(64) | NOT NULL, UNIQUE | SHA-256 of the random token; the token itself is never stored |
| expires_at | timestamptz | NOT NULL | 7 days after issue |
| used_at | timestamptz | NULL | Set when rotated; a second use means reuse |
| revoked_at | timestamptz | NULL | Logout or reuse detection |
| created_at | timestamptz | NOT NULL, default `now()` | Audit |

Rows are not purged initially; cleanup of expired rows can be added later.

## Indexes

| Index | Serves |
| --- | --- |
| `users` PK; unique `email` | Lookups by ID; login |
| `chats` PK; unique `direct_key` | Lookups by ID; find-or-create |
| `chat_members` PK `(chat_id, user_id)` | Membership check (every chat request); list members of a chat |
| `chat_members (user_id)` | List a user's chats |
| `chat_members (chat_id)` unique WHERE `role = 'admin'` | At most one admin per chat |
| `refresh_tokens` unique `token_hash` | Look up a presented token |
| `refresh_tokens (session_id)`, `(user_id)` | Revoke a session; foreign key lookups |

No other indexes until a query needs one.

## Entity conventions

- Entities: `User`, `Chat`, `ChatMember`, `RefreshToken`, in their owning modules.
- Snake_case table and column names declared explicitly; camelCase properties.
- Explicit column types; `timestamptz` for all times.
- Relations are lazy-free and not eager: load them explicitly in queries.
- Constraints and indexes are given explicit names so errors can be matched reliably.
- Relation properties use `Relation<...>` with a type-only import, which `isolatedModules` requires and which avoids circular-import errors.
- Register every entity in `src/database/entities.ts`.
- `repository.insert()` writes generated values back into the object passed to it; do not reuse that object.
- UUID generation uses PostgreSQL's built-in `gen_random_uuid()`. Configure TypeORM accordingly (its default expects the `uuid-ossp` extension).

## Data integrity

- **Chat creation is one transaction:** insert the chat and all its members together, or nothing.
- **Concurrent direct creation:** if inserting `direct_key` raises a unique violation, roll back, read the existing chat and return it.
- **Group creation is not deduplicated:** repeating the request creates another group.
- **Member counts** (2 direct, 1 self, at most 100 group) are enforced by the service; the database cannot enforce a row count without triggers, which are not used.
- **Membership changes** run in a transaction that first locks the chat row (`SELECT ... FOR UPDATE`). The caller's membership and role are checked again under that lock.
- **Added members** get `joined_at` and `history_from` from `clock_timestamp()`. `now()` is the time the transaction started, which is before any wait for the lock.
- **Inside a transaction, run every query through its entity manager.** Asking the pool for a second connection while holding a lock can exhaust the pool and stall every request.
- **Admin leaving:** in the same transaction, delete the admin's row, then promote the member with the earliest `joined_at` (ties broken by `user_id`).
- **Refresh rotation:** mark the old token used with a conditional update (`WHERE used_at IS NULL AND revoked_at IS NULL`) so two concurrent refreshes cannot both succeed. A revocation caused by reuse must be **committed** before the 401 is thrown, not rolled back with it.
- **Session lock:** rotation and revocation first take `pg_advisory_xact_lock` on the session ID, then re-read the token. Without it, a revocation running beside a rotation does not see the new row and leaves it usable.
- **Deletion:** no feature deletes users or chats.
- Firestore data is not covered by PostgreSQL foreign keys. Removing a chat manually would leave Firestore documents behind.
- With TypeORM 1.x, `null` or `undefined` in a `where` condition throws by default. Keep that behaviour; query NULL columns with `IsNull()`.

## Migration strategy (D-021)

- `synchronize: false` in **every** environment, not only production.
- Migrations live in `src/database/migrations/` and are committed.
- A single CLI data source (`src/database/data-source.ts`) reads the same environment variables as the application.
- Migrations are run from compiled output (`dist/`), which works the same on both operating systems without `ts-node`.
- Generate, then **read and edit** the SQL before committing. Every migration has a working `down`.
- **Watch for data loss:** for some changes (a column length, for example) TypeORM generates `DROP COLUMN` followed by `ADD COLUMN`. Rewrite these as `ALTER COLUMN ... TYPE`.
- Add each new migration to the list in `src/database/migrations/index.ts`; a unit test fails if one is missing.
- Never edit a migration that has been committed; add a new one.
- Migrations are run explicitly by a command, not automatically at application start.
- Verify on an empty database: run all → revert → run again.
- The test database is built by the same migrations.

| Command | Does |
| --- | --- |
| `npm run migration:generate -- src/database/migrations/<Name>` | Writes a migration from entity changes |
| `npm run migration:check` | Fails if entities and database differ |
| `npm run migration:run` | Applies pending migrations |
| `npm run migration:revert` | Reverts the latest one |
| `npm run migration:show` | Lists applied and pending migrations |

Each builds first and acts on the database named in `.env`.
