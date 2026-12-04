// Entry point for the TypeORM CLI only. The application uses DatabaseModule.
import 'reflect-metadata';

import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';

import { envFilePath } from '../config/env-file';
import { validateDatabaseEnvironment } from '../config/environment';
import { buildDataSourceOptions } from './database.options';

// Variables already set in the shell take precedence over the file.
if (existsSync(envFilePath())) process.loadEnvFile(envFilePath());

export default new DataSource(
  buildDataSourceOptions(validateDatabaseEnvironment(process.env)),
);
