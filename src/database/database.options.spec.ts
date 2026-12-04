import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { buildDataSourceOptions } from './database.options';
import { MIGRATIONS } from './migrations';

const environment = {
  DB_HOST: 'localhost',
  DB_PORT: 5432,
  DB_USERNAME: 'chat_app',
  DB_PASSWORD: 'not-a-real-password',
  DB_NAME: 'chat_services',
  DB_SSL: false,
};

describe('buildDataSourceOptions', () => {
  it('never synchronizes or migrates automatically', () => {
    expect(buildDataSourceOptions(environment)).toMatchObject({
      synchronize: false,
      migrationsRun: false,
    });
  });

  it('verifies the server certificate when SSL is on', () => {
    expect(
      buildDataSourceOptions({ ...environment, DB_SSL: true }),
    ).toMatchObject({ ssl: { rejectUnauthorized: true } });
    expect(buildDataSourceOptions(environment)).toMatchObject({ ssl: false });
  });
});

describe('MIGRATIONS', () => {
  it('lists every migration file, oldest first', () => {
    // Files are named <timestamp>-<Name>.ts and classes <Name><timestamp>.
    const expected = readdirSync(join(__dirname, 'migrations'))
      .map((file) => /^(\d+)-(\w+)\.ts$/.exec(file))
      .filter((match) => match !== null)
      .sort((a, b) => Number(a[1]) - Number(b[1]))
      .map(([, timestamp, name]) => `${name}${timestamp}`);

    expect(MIGRATIONS.map((migration) => migration.name)).toEqual(expected);
  });
});
