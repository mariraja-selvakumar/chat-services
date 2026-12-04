import { DataSourceOptions } from 'typeorm';

import { DatabaseEnvironmentVariables } from '../config/environment';
import { ENTITIES } from './entities';
import { MIGRATIONS } from './migrations';

/** Shared by the application, the migration CLI and the tests. */
export function buildDataSourceOptions(
  environment: DatabaseEnvironmentVariables,
): DataSourceOptions {
  return {
    type: 'postgres',
    host: environment.DB_HOST,
    port: environment.DB_PORT,
    username: environment.DB_USERNAME,
    password: environment.DB_PASSWORD,
    database: environment.DB_NAME,
    ssl: environment.DB_SSL ? { rejectUnauthorized: true } : false,
    // Fail a request instead of hanging when the server does not answer.
    connectTimeoutMS: 5000,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    // The schema changes only through migrations, in every environment.
    synchronize: false,
    migrationsRun: false,
    // Use the built-in gen_random_uuid(); no extension has to be created.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
  };
}
