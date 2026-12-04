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
