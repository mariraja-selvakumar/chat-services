# 06. Development Setup

Covers Manjaro Linux and Windows 10/11. Only installation differs between them; configuration, environment variables and npm commands are identical.

> **Status after Phase 7:** the application needs a PostgreSQL database, a `JWT_SECRET` and a `FIREBASE_PROJECT_ID` to start. Messages need either Firebase credentials or the local emulator. The tests need Java 21+. Versions follow D-007 and D-008 (**Approved**).
>
> **Verified** on Manjaro with Node 26.13.1: `npm ci`, build, lint, tests, migrations and startup, against a temporary PostgreSQL 18.7 container with the role and databases below and the Firestore emulator on a temporary Java 21 runtime. The **local PostgreSQL and Java installation steps, the `fnm` steps, the credential options and the real Firebase project have not been tried**. **Windows is not yet verified** (planned by Phase 7).

## What you need

| Tool | Version | Used for |
| --- | --- | --- |
| Git | any recent | Source control |
| fnm | any recent | Node.js version management on both systems |
| Node.js | 26.x | Runtime |
| npm | bundled with Node 26 | Package manager |
| PostgreSQL | 18.x | Database |
| Java (JDK) | 21 or newer | Firestore emulator (tests) |

## Manjaro Linux

### Tools

```bash
sudo pacman -Syu
sudo pacman -S git fnm postgresql jdk21-openjdk
```

Add to `~/.zshrc` (use `--shell bash` in `~/.bashrc` for bash), then open a new terminal:

```bash
eval "$(fnm env --use-on-cd --shell zsh)"
```

If the system `nodejs` package is also installed, fnm's version takes precedence in shells where the line above ran. Do not rely on the system package: it follows the rolling release and will change major version.

### PostgreSQL

Initialise once (skip if `/var/lib/postgres/data` already holds a cluster):

```bash
sudo -iu postgres initdb -D /var/lib/postgres/data --locale=C.UTF-8 --encoding=UTF8 \
  --auth-local=peer --auth-host=scram-sha-256
sudo systemctl enable --now postgresql
sudo -u postgres psql
```

Continue with [Create the databases](#create-the-databases-both-systems).

## Windows

Run in PowerShell:

```powershell
winget install --id Git.Git
winget install --id Schniz.fnm
winget install --id PostgreSQL.PostgreSQL.18
winget install --id EclipseAdoptium.Temurin.21.JDK
```

Add to your PowerShell profile (`notepad $PROFILE`), then open a new terminal:

```powershell
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
```

If the profile does not run, allow local scripts once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

PostgreSQL installs as a Windows service. Note the `postgres` password you set during installation. Add the PostgreSQL `bin` directory (by default `C:\Program Files\PostgreSQL\18\bin`) to your `PATH`, then:

```powershell
psql -U postgres -h localhost
```

## Create the databases (both systems)

In the `psql` session:

```sql
CREATE ROLE chat_app LOGIN;
\password chat_app
CREATE DATABASE chat_services OWNER chat_app;
CREATE DATABASE chat_services_test OWNER chat_app;
\q
```

Check (both systems): `psql -h localhost -U chat_app -d chat_services -c "select version();"`

## Node.js and npm (both systems)

```bash
fnm install 26
fnm default 26
node -v
npm -v
```

The repository has a `.node-version` file (`26`), so fnm selects the version automatically, and an `engines` field with `engine-strict=true` in `.npmrc`, so the wrong major fails early.

npm rules:

- npm only; never yarn or pnpm. Commit `package-lock.json`.
- `npm ci` for a clean install from the lockfile; `npm install <name>` only when changing dependencies.
- Do not upgrade npm globally; use the version bundled with Node 26.
- Dependency install scripts are restricted in current npm (blocked by default in npm 12). Review each one and record the decision in the `allowScripts` field of `package.json` (`npm install-scripts approve <package>` or `deny`). `@scarf/scarf` (analytics) and `@parcel/watcher` (rebuilds a prebuilt binary) are denied.

### Check your global Git ignore

A personal global ignore file can silently hide files this project must commit. Check:

```bash
git config --get core.excludesfile
git check-ignore -v --no-index package-lock.json .node-version .env.example
```

Each output line is `source:line:pattern  path`. A pattern beginning with `!`, or no line for a file, means it is **not** ignored. On the machine used for Phase 0, a global rule ignores `package-lock.json` (and `.nvmrc`), so the lockfile would silently be left out of commits. The repository `.gitignore` contains `!package-lock.json`, which overrides the global rule.

## Firebase

The Firebase project and Firestore database **already exist**. Do not create new ones, and do not change settings or rules without approval.

Get from the project owner: the project ID, the database ID (usually `(default)`) and access to the project.

### Credentials (Application Default Credentials, D-023)

The application calls `applicationDefault()` and never receives a key path or key contents in code.

**Option A: service account key (recommended)**

1. Preferably use a dedicated development service account with only the `Cloud Datastore User` role (created in Google Cloud IAM by a project administrator).
2. Create its JSON key. For the default Firebase service account: Firebase console → Project settings → Service accounts → **Generate new private key**.
3. Store the file **outside the repository**:

   | System | Suggested location | Protect it |
   | --- | --- | --- |
   | Manjaro | `~/.config/chat-services/firebase-key.json` | `chmod 600` on the file |
   | Windows | `%USERPROFILE%\.config\chat-services\firebase-key.json` | Keep it inside your user profile |

4. Put its full path in your `.env` as `GOOGLE_APPLICATION_CREDENTIALS`. Write the full path (`~` and `%USERPROFILE%` are not expanded). On Windows use forward slashes, for example `C:/Users/<you>/.config/chat-services/firebase-key.json`.

**Option B: your own Google account**

Install the Google Cloud CLI (AUR `google-cloud-cli` on Manjaro; Google's installer on Windows), run `gcloud auth application-default login`, and leave `GOOGLE_APPLICATION_CREDENTIALS` unset. This avoids a key file, but your account needs Firestore access.

### Firestore emulator

Used by automated tests, and optionally for development. It runs locally, needs Java 21+ and no real credentials. `firebase-tools` is a dev dependency (D-022, D-032) and `firebase.json` sets the port. The first run downloads the emulator (into `~/.cache/firebase`).

To run the application against it, start `npm run emulator` in another terminal and set in `.env`:

```text
FIREBASE_PROJECT_ID=demo-chat-services
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
```

Emulator data is lost when it stops.

## Environment variables

`.env.example` holds placeholder values only and gains variables as phases need them. Copy it to `.env` (`cp .env.example .env`, which also works in PowerShell) and fill it in. `.env` is never committed.

| Variable | Example | Needed from | Notes |
| --- | --- | --- | --- |
| NODE_ENV | `development` | Phase 1 | `development`, `test`, `production` |
| PORT | `3000` | Phase 1 | |
| SWAGGER_ENABLED | `true` | Phase 1 | Off unless set |
| DB_HOST | `localhost` | Phase 2 | |
| DB_PORT | `5432` | Phase 2 | |
| DB_USERNAME | `chat_app` | Phase 2 | |
| DB_PASSWORD | *(your own)* | Phase 2 | Secret |
| DB_NAME | `chat_services` | Phase 2 | Tests use `chat_services_test` |
| DB_SSL | `false` | Phase 2 | `true` for any non-local database |
| JWT_SECRET | *(generated)* | Phase 3 | Secret, at least 32 characters; generate it randomly |
| JWT_EXPIRES_IN | `900` | Phase 3 | Access token lifetime, seconds |
| REFRESH_TOKEN_EXPIRES_IN | `604800` | Phase 3 | Refresh token lifetime, seconds |
| JWT_ISSUER | `chat-services` | Phase 3 | |
| JWT_AUDIENCE | `chat-services-api` | Phase 3 | |
| FIREBASE_PROJECT_ID | *(from owner)* | Phase 5 | |
| FIRESTORE_DATABASE_ID | `(default)` | Phase 5 | |
| GOOGLE_APPLICATION_CREDENTIALS | *(full path)* | Phase 5 | Leave unset for Option B or the emulator |
| FIRESTORE_EMULATOR_HOST | `localhost:8080` | Phase 5 | Set only to use the emulator |

Generate a JWT secret on either system:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

When `NODE_ENV` is `test` (Jest sets it), the application reads `.env.test` (ignored by Git) instead of `.env`. Create `.env.test` with the same `DB_` variables and `DB_NAME=chat_services_test`.

`DB_HOST`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET` and `FIREBASE_PROJECT_ID` are required (the migration commands need only the `DB_` ones). `.env.test` needs a `JWT_SECRET` too; the test setup sets the Firebase values itself. Variables already set in the shell take precedence over the file.

## Running the application

Available from the phase that introduces each script:

```bash
npm ci
npm run build
npm run migration:run      # creates or updates the tables
npm run start:dev
```

Swagger UI: `http://localhost:3000/docs` when `SWAGGER_ENABLED=true`.

## Running tests

```bash
npm run typecheck          # type errors, test files included
npm test                   # unit tests, no external services
npm run test:cov
npm run test:int           # PostgreSQL and Java; starts the emulator; erases the test database
npm run test:e2e           # PostgreSQL and Java; starts the emulator
```

## Verifying on Windows

Not done yet; the Phase 7 checklist item stays open until it is. After the Windows setup and the databases above, in PowerShell:

```powershell
git clone https://github.com/mariraja-selvakumar/chat-services.git
cd chat-services
node -v                      # v26.x
java -version                # 21 or newer
Copy-Item .env.example .env  # set DB_PASSWORD, JWT_SECRET, FIREBASE_PROJECT_ID
Copy-Item .env .env.test     # then set DB_NAME=chat_services_test in .env.test
npm ci
npm run build
npm run lint
npm run format:check
npm run typecheck
npm test
npm run test:int
npm run test:e2e
npm run migration:run
npm run migration:check
```

Every command should succeed. Then run `npm run start:dev`, check that `http://localhost:3000/docs` opens with `SWAGGER_ENABLED=true`, and stop it with Ctrl+C. Report any failure with its output. The things most likely to differ on Windows are line endings in `format:check`, the quoted emulator commands in `test:int` and `test:e2e`, and port 8080 being taken.

## Daily workflow (both systems)

`git pull` → `npm ci` if the lockfile changed → `npm run migration:run` if migrations changed → work → build, lint, test → show changes and wait for approval before committing (see [CLAUDE.md](../CLAUDE.md#git-workflow)).

## Operating system differences

| Topic | Manjaro | Windows |
| --- | --- | --- |
| Shell | zsh or bash | PowerShell |
| PostgreSQL control | `systemctl` | Services (`services.msc`), service `postgresql-x64-18` |
| `psql` admin login | `sudo -u postgres psql` | `psql -U postgres -h localhost` |
| Path style in `.env` | `/home/...` | `C:/Users/...` |
| Line endings | LF | LF too, enforced by `.gitattributes` |
| File name case | Sensitive | Insensitive: match import casing exactly |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `node -v` shows the wrong major | The fnm shell line is missing, or the terminal predates it |
| `EBADENGINE` during install | Switch to Node 26 |
| `ECONNREFUSED ...:5432` | PostgreSQL is not running: `systemctl status postgresql` / check the Windows service |
| `password authentication failed` | `.env` values; reset with `\password chat_app` |
| PostgreSQL fails to start after a Manjaro update | A new major version needs `pg_upgrade`; see the Arch Wiki "PostgreSQL" page before updating across majors |
| `Could not load the default credentials` | `GOOGLE_APPLICATION_CREDENTIALS` path is wrong, or run the gcloud login |
| Firestore `PERMISSION_DENIED` | The account lacks Firestore access, or the project ID is wrong |
| Firestore `NOT_FOUND` on first call | Wrong project ID or database ID |
| Emulator will not start | `java -version` must be 21+; port 8080 must be free |
| `ERR_REQUIRE_ASYNC_MODULE` or `ERR_REQUIRE_ESM` in Jest | Node older than 24.9, or Jest was run without `--experimental-vm-modules`; use the npm scripts ([testing strategy](10-testing-strategy.md#jest-configuration)) |
| `EADDRINUSE` on port 3000 | Change `PORT` or stop the other process |
| TypeScript or Nest CLI errors after installing packages | TypeScript 7 was installed; pin `typescript@~6.0` |
| Native module fails to load | Its install script was blocked; see the npm rules above |
