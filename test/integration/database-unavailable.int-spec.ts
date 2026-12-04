import { DataSource } from 'typeorm';

import { validateDatabaseEnvironment } from '../../src/config/environment';
import { isDatabaseUnavailable } from '../../src/database/database-unavailable';
import { buildDataSourceOptions } from '../../src/database/database.options';

/** The errors the real driver raises, not hand-made ones. */
describe('isDatabaseUnavailable (integration)', () => {
  const environment = validateDatabaseEnvironment(process.env);

  const failureOf = (work: Promise<unknown>): Promise<unknown> =>
    work.then(
      () => {
        throw new Error('expected a failure');
      },
      (error: unknown) => error,
    );

  it('recognises a server that is not listening', async () => {
    const dataSource = new DataSource(
      buildDataSourceOptions(
        validateDatabaseEnvironment({ ...process.env, DB_PORT: '1' }),
      ),
    );

    const error = await failureOf(dataSource.initialize());

    expect(isDatabaseUnavailable(error)).toBe(true);
  });

  it('recognises a connection the server drops', async () => {
    const dataSource = await new DataSource(
      buildDataSourceOptions(environment),
    ).initialize();

    const error = await failureOf(
      dataSource.query('SELECT pg_terminate_backend(pg_backend_pid())'),
    );
    await dataSource.destroy();

    expect(isDatabaseUnavailable(error)).toBe(true);
  });

  it('does not treat a rejected query as an outage', async () => {
    const dataSource = await new DataSource(
      buildDataSourceOptions(environment),
    ).initialize();

    const error = await failureOf(dataSource.query('SELECT * FROM missing'));
    await dataSource.destroy();

    expect(isDatabaseUnavailable(error)).toBe(false);
  });
});
