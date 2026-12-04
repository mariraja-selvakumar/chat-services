# chat-services
A scalable chat backend (direct and group chats) built with NestJS, TypeScript, PostgreSQL, TypeORM, and Firebase Firestore. Supports chat creation, group membership, message management, message ordering, read receipts, and last-seen tracking.

## Status

**Phase 7: tested on Manjaro; Windows not yet verified.** Users can register and log in, create direct, self and group chats, manage group members, send and list messages, mark them as read, record last seen and list their chats. It has been tested against the Firestore emulator only, not a real Firebase project. Phases are listed in the [implementation plan](docs/08-implementation-plan.md).

## Quick start

Needs Node.js 26 and PostgreSQL 18, plus Java 21+ for the tests (see [development setup](docs/06-development-setup.md)).

```bash
npm ci
cp .env.example .env       # then set DB_PASSWORD, JWT_SECRET and FIREBASE_PROJECT_ID
npm run migration:run
npm run start:dev          # Swagger UI: http://localhost:3000/docs
npm run build
npm run lint
npm run typecheck
npm test
npm run test:int           # needs .env.test
npm run test:e2e           # needs .env.test
```

## How data is split

| Store | Holds |
| --- | --- |
| PostgreSQL | Users, chats, chat members, refresh tokens. **Source of truth for membership and authorization.** |
| Firebase Firestore | Messages, read receipts, last-seen information |

Clients talk only to this API. They do not access Firestore directly.

## API

Available now:

- `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`
- `POST /chat/create`
- `POST /chat/:chatId/message/send`, `GET /chat/:chatId/messages`
- `POST /chat/:chatId/message/:messageId/read`, `POST /chat/:chatId/lastseen`
- `GET` and `POST /chat/:chatId/members`, `DELETE /chat/:chatId/members/:userId`
- `GET /user/:userId/chats`

The six required APIs:

| Method and path | Purpose |
| --- | --- |
| `POST /chat/create` | Create a group, or create (or return) a direct or self chat |
| `POST /chat/:chatId/message/send` | Send a message |
| `GET /chat/:chatId/messages?limit=50` | List messages |
| `POST /chat/:chatId/message/:messageId/read` | Mark a message as read |
| `POST /chat/:chatId/lastseen` | Update last seen |
| `GET /user/:userId/chats` | List a user's chats |

Details are in the [API specification](docs/05-api-specification.md).

## Documentation

| Document | Contents |
| --- | --- |
| [00 Project overview](docs/00-project-overview.md) | Objectives, stack, scope |
| [01 Requirements](docs/01-requirements.md) | Functional and non-functional requirements |
| [02 System architecture](docs/02-system-architecture.md) | Modules, layers, request lifecycle |
| [03 Database design](docs/03-database-design.md) | PostgreSQL schema and migrations |
| [04 Firestore design](docs/04-firestore-design.md) | Collections, ordering, pagination |
| [05 API specification](docs/05-api-specification.md) | Endpoints, validation, errors |
| [06 Development setup](docs/06-development-setup.md) | Manjaro and Windows setup |
| [07 Coding standards](docs/07-coding-standards.md) | Conventions and quality rules |
| [08 Implementation plan](docs/08-implementation-plan.md) | Phases 0 to 8 |
| [09 Implementation checklist](docs/09-implementation-checklist.md) | Progress tracking |
| [10 Testing strategy](docs/10-testing-strategy.md) | Unit, integration, end-to-end |
| [11 Security guidelines](docs/11-security-guidelines.md) | Security rules |
| [Decisions log](docs/decisions-log.md) | Approved and proposed decisions |
| [CLAUDE.md](CLAUDE.md) | Working rules for development, including the Git workflow |
