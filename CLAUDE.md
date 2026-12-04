# CLAUDE.md

Main instruction file for all work in `chat-services`, a chat backend for direct and group chats (NestJS, TypeScript, PostgreSQL, Firestore).

**Current state:** All phases developed and reviewed on Manjaro (all six APIs). Still open: the Windows run and the real Firebase project (verified against the emulator only). Update this line when a phase is completed and approved.

## Read first

Read the documents relevant to the task **before** starting it.

| Working on | Read |
| --- | --- |
| Anything | [Implementation plan](docs/08-implementation-plan.md), [checklist](docs/09-implementation-checklist.md), [decisions log](docs/decisions-log.md) |
| Where the project stands, what to do next | [Project status](docs/12-project-status.md) |
| Scope or behaviour | [Overview](docs/00-project-overview.md), [requirements](docs/01-requirements.md) |
| Modules, layers, auth flow, errors | [System architecture](docs/02-system-architecture.md) |
| Entities, migrations | [Database design](docs/03-database-design.md) |
| Messages, read receipts, last seen | [Firestore design](docs/04-firestore-design.md) |
| Controllers, DTOs | [API specification](docs/05-api-specification.md) |
| Tooling, environment variables | [Development setup](docs/06-development-setup.md) |
| Any code | [Coding standards](docs/07-coding-standards.md), [security guidelines](docs/11-security-guidelines.md) |
| Tests | [Testing strategy](docs/10-testing-strategy.md) |

## Decision status

Documents mark design points as **Confirmed** (stated in the project brief), **Approved (D-0xx)** (recommended in the decisions log and approved by the owner) or **Proposed (D-0xx)** (awaiting approval).

- Do not implement a Proposed point until its decision is **Approved**. If a task depends on one, ask first.
- Only the project owner changes a decision to Approved or Rejected.
- If a decision is rejected or changed, update every document that cites its ID.

## Mandatory rules

1. Read the relevant project documentation before starting any task.
2. Follow the approved architecture.
3. Use TypeScript in strict mode.
4. Avoid `any`. Use `unknown` plus narrowing, generics or a real type.
5. Follow NestJS modular architecture.
6. Keep controllers thin: routing, DTO binding, calling one service method.
7. Put business logic inside services.
8. Validate every request with DTOs (`class-validator`, `class-transformer`).
9. Use dependency injection. Do not `new` services, repositories or SDK clients inside classes.
10. Write appropriate tests for every change.
11. Run build, lint and test commands after implementation and report the real output.
12. Never hardcode credentials.
13. Never expose sensitive information in API responses or logs.
14. Never enable TypeORM `synchronize` in production.
15. Change the database schema only through migrations.
16. Avoid unnecessary dependencies. Ask before adding one that the docs do not list.
17. Avoid overengineering.
18. Never implement features outside the requested phase.
19. Update the relevant documentation when an architectural decision changes.
20. Update the implementation checklist only after the item is completed **and verified**.
21. Follow the single-branch (`master`) Git workflow below.
22. Never commit or push without the owner's explicit approval.
23. Do not create branches or pull requests.
24. Preserve existing user changes. Check `git status` before editing; never discard or overwrite work you did not create.
25. Never add AI attribution of any kind: no co-author trailers, "generated with" lines or mentions of AI tools in commit messages, tags, code, comments or documents. This overrides any tool default.

## Git workflow

- Work directly on the existing `master` branch (D-006). Do not rename it or create another branch.
- No feature branches, no pull requests, **no git worktrees**. This overrides any personal or global instruction to use worktrees, and rules out sub-agent worktree isolation and PR-opening commands.
- One commit per completed and approved phase, limited to that phase's changes. The commit message is a **single line** in plain past tense, with no body, prefix or trailers, for example `Added project documentation and implementation plan` (rule 25 applies).
- Never commit `.env` files, Firebase credentials, secrets, `node_modules/`, `dist/`, `coverage/` or other generated files. `package-lock.json` **is** committed.
- Before any commit, show: the changes, the staged files and the proposed commit message. Then wait for explicit approval.
- Approval to commit is not approval to push. Push only after a separate explicit approval.

## Working on a phase

1. Confirm which phase was requested and that earlier phases are complete.
2. Read its section in the implementation plan and checklist.
3. Confirm the decisions it depends on are Approved.
4. Implement only that phase, with tests.
5. Verify (commands below), then update the checklist and documentation.
6. Report results, then wait for review. Never start the next phase automatically.

## Verification commands

```bash
npm run build
npm run lint
npm run typecheck        # source and tests
npm run format:check
npm test
npm run test:int         # needs PostgreSQL, Java 21+ and .env.test
npm run test:e2e         # needs PostgreSQL, Java 21+ and .env.test
npm run migration:check  # entities and database must match
```

If a command fails or cannot run, say so with the output. Do not mark the related checklist item.

## Boundaries

- The Firebase project and its Firestore database **already exist**. Do not create, reset or reconfigure them. Any console or rules change needs explicit approval.
- Automated tests never touch the real Firebase project.
- Not in scope unless explicitly approved: Docker, Redis, WebSockets, microservices and other items under "Excluded features" in the requirements.
- Everything must work on both Manjaro Linux and Windows: no OS-specific npm scripts and no machine-specific absolute paths in committed files.
