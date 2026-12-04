import { MigrationInterface } from 'typeorm';

import { InitialSchema1796370598757 } from './1796370598757-InitialSchema';

/**
 * Every migration, oldest first. Add each new one here: an explicit list loads
 * the same way on every operating system and in tests.
 */
export const MIGRATIONS: (new () => MigrationInterface)[] = [
  InitialSchema1796370598757,
];
