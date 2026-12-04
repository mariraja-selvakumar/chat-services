import { DataSource } from 'typeorm';

/** Applies pending migrations and removes all rows. Test databases only. */
export async function prepareTestDatabase(
  dataSource: DataSource,
): Promise<void> {
  await dataSource.runMigrations();
  await emptyTables(dataSource);
}

export async function emptyTables(dataSource: DataSource): Promise<void> {
  const tables = dataSource.entityMetadatas.map((entity) => entity.tableName);
  await dataSource.query(`TRUNCATE ${tables.join(', ')} CASCADE`);
}
