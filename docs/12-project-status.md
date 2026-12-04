# 12. Project Status

**As of 2026-12-04** (code at commit `6324428`). A summary for picking the project up again; the linked documents hold the detail.

## Where it stands

All planned development phases are done on Manjaro Linux. **The project is not ready for release:** it has never run against a real Firebase project and has not been verified on Windows.

## What is built

- The six required APIs: create chat, send message, list messages, mark as read, update last seen, list a user's chats.
- Register, log in, refresh and log out, with rate limits.
- Direct, self and group chats; a group admin can add and remove members.
- PostgreSQL decides who is in a chat; Firestore holds messages, read receipts and last seen.

See the [API specification](05-api-specification.md) and [system architecture](02-system-architecture.md).

## Verification so far

| Check | Result |
| --- | --- |
| Unit, integration and end-to-end tests | 162, 74 and 288 pass |
| Coverage, three levels combined | 97.8% lines, 84.3% branches |
| Entities against the database | No differences |
| `npm audit` | Runtime: none. Development tools: 29 moderate, no high |
| Setup guide | Its commands worked in a fresh Manjaro container |

All of it used the Firestore **emulator**. Details and exceptions are in the [testing strategy](10-testing-strategy.md#recorded-results-phases-7-and-8-2026-12-04-manjaro).

## Next steps

In suggested order:

1. **Run it locally.** Follow the [development setup](06-development-setup.md): install the tools, create the databases and try the APIs in Swagger with the emulator. No Firebase access is needed.
2. **Connect the real Firebase project.** The biggest remaining risk. Needs the project ID, database ID, region, Native mode and the current security rules, plus a key file kept outside the repository. Writing test data and changing rules each need approval. Check what the emulator cannot show: many members reading one message, and behaviour during an outage. Fix the first known limitation below at the same time.
3. **Verify on Windows** using [these steps](06-development-setup.md#verifying-on-windows).
4. **Plan deployment** once the target is known: HTTPS, trusted proxy settings, production secrets and database roles ([security guidelines](11-security-guidelines.md)). Deployment is not in the current scope.

The items that block release are tracked in the [implementation checklist](09-implementation-checklist.md#remaining-before-release).

## Known limitations

### Worth fixing

- **A saved message can return 503.** If Firestore fails just after saving it, while the server time is being read back, the client is told the send failed, and a retry creates a duplicate.

### Not confirmed

- Firestore errors caused by overload (`ABORTED`, `RESOURCE_EXHAUSTED`) would probably be answered with 500 instead of 503. Neither has been seen.

### Accepted

- A send that timed out may still be saved later (D-033).
- If one user's "mark as read" calls overlap, the later time may replace the earlier (D-034).
- Rate limits are held in memory, per instance.
- The chat list has no pagination, and old refresh token rows are never removed.
- There is no way to look up another user's ID through the API (D-026).
- No load testing: no targets have been given.

### Minor

- If a user is deleted from the database by hand while their access token is valid, creating a chat returns 500. No feature deletes users.

Features that were deliberately left out are listed under [excluded features](01-requirements.md#excluded-features).
