# 06. Development Setup

Covers Manjaro Linux and Windows 10/11. Only installation differs between them; configuration, environment variables and npm commands are identical.

> The application needs a PostgreSQL database, a `JWT_SECRET` and a `FIREBASE_PROJECT_ID` to start. Anything that touches messages (sending, listing, the chat list, read receipts, last seen) needs Firebase credentials or the local emulator. The tests, and the emulator, need Java 21+. Versions follow D-007 and D-008 (**Approved**).
>
> **Verified** (2026-12-04) by running this guide's commands in a fresh Manjaro container (the sections were reordered afterwards): the packages, `initdb`, the databases, `fnm`, `npm ci`, build, migrations, every test command, the emulator and both ways of starting the app. A container has no `systemd`, so the `systemctl` command was not run. The **Firebase credential options and the real Firebase project have not been tried**, and **Windows is not verified**.

## Order of steps

1. Install the tools ([Manjaro](#manjaro-linux) or [Windows](#windows)).
2. [Create the databases](#create-the-databases-both-systems) and set up [Node.js](#nodejs-and-npm-both-systems).
3. [Get the code](#get-the-code-and-configure-it) and create `.env`.
4. Choose [Firebase credentials or the emulator](#firebase).
5. [Run the application](#running-the-application) and the [tests](#running-tests).

## What you need

| Tool | Version | Used for |
| --- | --- | --- |
| Git | any recent | Source control |
| fnm | any recent | Node.js version management on both systems |
| Node.js | 26.x | Runtime |
| npm | bundled with Node 26 | Package manager |
| PostgreSQL | 18.x | Database |
| Java (JDK) | 21 or newer | Firestore emulator (tests and local development) |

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
winget install --id PostgreSQL.PostgreSQL.18 --interactive
winget install --id EclipseAdoptium.Temurin.21.JDK
```

Add to your PowerShell profile (`notepad $PROFILE`), then open a new terminal:

```powershell
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
```

If the profile does not run, allow local scripts once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

`--interactive` shows the PostgreSQL installer so that you can choose the `postgres` password; note it. PostgreSQL installs as a Windows service. Add the PostgreSQL `bin` directory (by default `C:\Program Files\PostgreSQL\18\bin`) to your `PATH`, then:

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
- Dependency install scripts are restricted in current npm (blocked by default in npm 12). Review each one and record the decision in the `allowScripts` field of `package.json` (`npm install-scripts approve <package>` or `deny`). The packages listed there with `false` are denied, for example `@scarf/scarf` (analytics) and `@parcel/watcher` (rebuilds a prebuilt binary).

### Check your global Git ignore

A personal global ignore file can silently hide files this project must commit. Check:

```bash
git config --get core.excludesfile
git check-ignore -v --no-index package-lock.json .node-version .env.example
```

Each output line is `source:line:pattern  path`. A pattern beginning with `!`, or no line for a file, means it is **not** ignored. On the machine used for Phase 0, a global rule ignores `package-lock.json` (and `.nvmrc`), so the lockfile would silently be left out of commits. The repository `.gitignore` contains `!package-lock.json`, which overrides the global rule.

## Get the code and configure it

```bash
git clone https://github.com/mariraja-selvakumar/chat-services.git
cd chat-services
npm ci
cp .env.example .env       # also works in PowerShell
```

Fill in `.env` as described below.

## Environment variables

`.env.example` holds placeholder values only. `.env` is never committed.

| Variable | Example | Notes |
| --- | --- | --- |
| NODE_ENV | `development` | `development`, `test`, `production` |
| PORT | `3000` | |
| SWAGGER_ENABLED | `true` | Off unless set |
| DB_HOST | `localhost` | |
| DB_PORT | `5432` | |
| DB_USERNAME | `chat_app` | |
| DB_PASSWORD | *(your own)* | Secret |
| DB_NAME | `chat_services` | Tests use `chat_services_test` |
| DB_SSL | `false` | `true` for any non-local database |
| JWT_SECRET | *(generated)* | Secret, at least 32 characters; generate it randomly |
| JWT_EXPIRES_IN | `900` | Access token lifetime, seconds |
| REFRESH_TOKEN_EXPIRES_IN | `604800` | Refresh token lifetime, seconds |
| JWT_ISSUER | `chat-services` | |
| JWT_AUDIENCE | `chat-services-api` | |
| FIREBASE_PROJECT_ID | *(from owner)* | |
| FIRESTORE_DATABASE_ID | `(default)` | |
| GOOGLE_APPLICATION_CREDENTIALS | *(full path)* | Leave unset for Option B or the emulator |
| FIRESTORE_EMULATOR_HOST | `127.0.0.1:8080` | Set only to use the emulator |

Generate a JWT secret on either system:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

When `NODE_ENV` is `test` (Jest sets it), the application reads `.env.test` (ignored by Git) instead of `.env`. Create `.env.test` with the same `DB_` variables, `DB_NAME=chat_services_test` and a `JWT_SECRET`.

`DB_HOST`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET` and `FIREBASE_PROJECT_ID` are required (the migration commands need only the `DB_` ones). The test setup sets the Firebase values itself. Variables already set in the shell take precedence over the file.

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

This is the way to run the whole application without access to the Firebase project. Start `npm run emulator` in a second terminal, leave it running, and set in `.env`:

```text
FIREBASE_PROJECT_ID=demo-chat-services
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
```

Emulator data is lost when it stops.

## Running the application

If you use the emulator, start `npm run emulator` in a second terminal first.

```bash
npm run build
npm run migration:run      # creates or updates the tables
npm run start:dev
```

Swagger UI: `http://localhost:3000/docs` when `SWAGGER_ENABLED=true`.

## Running tests

Create `.env.test` first (see [environment variables](#environment-variables)). Stop `npm run emulator` before `test:int` and `test:e2e`: they start their own on the same port.

```bash
npm run lint
npm run format:check
npm run typecheck          # type errors, test files included
npm test                   # unit tests, no external services
npm run test:cov
npm run test:int           # PostgreSQL and Java; starts the emulator; erases the test database
npm run test:e2e           # PostgreSQL and Java; starts the emulator
```

## Verifying on Windows

Not done yet; the Phase 7 checklist item stays open until it is. Complete the Windows setup, the databases and [get the code](#get-the-code-and-configure-it). Then set `DB_PASSWORD`, `JWT_SECRET` and `FIREBASE_PROJECT_ID` in `.env`, and only after that:

```powershell
Copy-Item .env .env.test
```

Set `DB_NAME=chat_services_test` in `.env.test`. Then:

```powershell
node -v                      # v26.x
java -version                # 21 or newer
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
| Emulator will not start | `java -version` must be 21+ (on Manjaro, `archlinux-java status` shows the default); port 8080 must be free |
| `ERR_REQUIRE_ASYNC_MODULE` or `ERR_REQUIRE_ESM` in Jest | Node older than 24.9, or Jest was run without `--experimental-vm-modules`; use the npm scripts ([testing strategy](10-testing-strategy.md#jest-configuration)) |
| `EADDRINUSE` on port 3000 | Change `PORT` or stop the other process |
| TypeScript or Nest CLI errors after installing packages | TypeScript 7 was installed; pin `typescript@~6.0` |
| Native module fails to load | Its install script was blocked; see the npm rules above |
