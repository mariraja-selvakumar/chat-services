import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// Parsed by hand: process.loadEnvFile() would not reach Jest's copy of the env.
if (existsSync('.env.test')) {
  for (const [name, value] of Object.entries(
    parseEnv(readFileSync('.env.test', 'utf8')),
  )) {
    process.env[name] ??= value;
  }
}

// These suites erase data, so they only ever run against a test database.
if (
  process.env.NODE_ENV !== 'test' ||
  !process.env.DB_NAME?.endsWith('_test')
) {
  throw new Error(
    'Refusing to run: NODE_ENV must be "test" and DB_NAME must end with "_test".',
  );
}

// Firestore tests run only against the local emulator, under a "demo-" project
// ID, which cannot reach a real project whatever .env.test says.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
    'Refusing to run: FIRESTORE_EMULATOR_HOST is not set. Use the npm scripts.',
  );
}
process.env.FIREBASE_PROJECT_ID = 'demo-chat-services';
process.env.FIRESTORE_DATABASE_ID = '(default)';
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
// Do not go looking for a cloud host to take credentials from.
process.env.METADATA_SERVER_DETECTION = 'none';
