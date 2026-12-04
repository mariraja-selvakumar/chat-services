# 07. Coding Standards

## TypeScript

- `"strict": true` (**Confirmed**), plus `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `forceConsistentCasingInFileNames`.
- Check the scaffolded `tsconfig.json`: do not keep any option that relaxes `strict`.
- Stay on TypeScript 6.0.x (D-008).
- No `any`; the linter treats it as an error. Use `unknown` and narrow.
- No `@ts-ignore`. If `@ts-expect-error` is unavoidable, state why on the same line.
- Avoid non-null assertions (`!`) except on decorated DTO and entity properties that the framework assigns.
- Explicit return types on public methods. `async`/`await`, no floating promises.

## NestJS conventions

- One module per feature area, as listed in [system architecture](02-system-architecture.md#modules).
- Controllers are thin; services hold business logic.
- Cross-cutting behaviour uses guards, pipes, filters and decorators.
- Register the validation pipe and JWT guard globally; opt out with `@Public()`.

## Naming

| Item | Convention | Example |
| --- | --- | --- |
| Files | kebab-case with type suffix | `send-message.dto.ts`, `chats.service.ts` |
| Classes, interfaces, types | PascalCase, no `I` prefix | `MessagesService`, `MessageResponseDto` |
| Variables, functions | camelCase | `findOrCreateChat` |
| Constants, injection tokens | UPPER_SNAKE_CASE | `FIRESTORE` |
| Database tables, columns | snake_case, plural tables | `chat_members.joined_at` |
| Firestore collections, fields | camelCase | `lastSeen.lastSeenAt` |
| Tests | `*.spec.ts`, `*.int-spec.ts`, `*.e2e-spec.ts` | |

Route paths come from the [API specification](05-api-specification.md) exactly; do not "tidy" them.

## Module organization

```text
chats/
├── chats.module.ts
├── chats.controller.ts
├── chats.service.ts
├── chats.service.spec.ts
├── dto/
├── entities/
└── guards/
```

Create a folder only when it has content. No barrel `index.ts` files.

## DTO validation

- Every body and query has a DTO class with `class-validator` decorators.
- `RequestShapePipe` (`src/common/`) is registered before it; keep that order.
- Global `ValidationPipe`: `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`.
- Convert query values explicitly with `@Type(() => Number)`; do not enable implicit conversion.
- Always bound strings and numbers (`@Min`, `@Max`). For text stored in PostgreSQL use `@StorableText(n)` from `src/common/string-rules.ts`, not `@MaxLength`: it counts characters as the column does and rejects NUL, both of which would otherwise cause a 500. Use `@MaxLength` for values that are never stored.
- Response DTOs are separate from entities. Never return an entity directly.
- Add Swagger decorators alongside the DTO and controller.

## Dependency injection

Constructor injection with `private readonly`. No manual instantiation of services or SDK clients, no service locator, no `forwardRef`.

## Exception handling

- Throw specific Nest HTTP exceptions with safe messages.
- Do not catch what you cannot handle, and never swallow an error.
- Translate expected driver errors where they happen; let the global filter deal with the rest ([architecture](02-system-architecture.md#exception-handling)).

## Logging

- Use `new Logger(ClassName.name)`; no `console.log`.
- Log events and identifiers, not content. The full list of what must never be logged is in [security guidelines](11-security-guidelines.md#logging-practices).

## Database access

- Inject TypeORM repositories into services, or the `DataSource` where transactions or multi-table queries need it; no extra repository abstraction.
- Inside a transaction, use its manager for every query.
- Parameterised queries only; never build SQL from input strings.
- Multi-row writes that must succeed together use one transaction (`dataSource.transaction`).
- Select only what is needed; never select `password_hash` outside login.
- Avoid N+1 queries.
- Schema changes only through migrations ([database design](03-database-design.md#migration-strategy-d-021)).

## Firebase access

- Import from modular entry points only: `firebase-admin/app`, `firebase-admin/firestore`.
- Initialise once, in `FirebaseModule`, with `applicationDefault()`.
- Wrap every public store method in `withDeadline` (D-033).
- Do not call `Firestore.terminate()`.
- Only the store classes in `messaging/` call Firestore; they accept and return plain typed objects.
- Use typed converters or explicit mapping; do not cast `DocumentData` blindly.
- Every query has a limit or reads known documents.

## Testing conventions

See the [testing strategy](10-testing-strategy.md). Name tests after behaviour ("returns 404 for a non-member"), arrange-act-assert, no order dependence between tests.

## Code quality

- `npm run build`, `npm run lint`, `npm run typecheck` and tests pass before a change is reported complete.
- Linting with oxlint (type-aware, warnings fail) and formatting with Prettier (D-008): `npm run lint`, `npm run format`, `npm run format:check`.
- No dead code, commented-out code or unexplained `TODO`s.
- Comments explain why, not what.
- No abstraction (generic base classes, wrappers, interfaces with one implementation) until a second real use exists.
- A new dependency needs a reason and approval.
