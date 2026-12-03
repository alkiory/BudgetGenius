import { AppDataSource } from './data-source';

/**
 * Compiled migration entrypoint for production.
 *
 * `setup-db.ts` creates the `bg_public` schema first (TypeORM cannot connect
 * to a schema that does not exist), then this runs every pending migration and
 * closes the pool. The compose stack runs both in a one-shot `migrate`
 * service; the API container itself only starts Node.
 */
async function migrate(): Promise<void> {
  await AppDataSource.initialize();
  try {
    const applied = await AppDataSource.runMigrations();
    console.log(
      applied.length === 0
        ? '✅ No pending migrations'
        : `✅ Applied ${applied.length} migration(s): ${applied
            .map((migration) => migration.name)
            .join(', ')}`,
    );
  } finally {
    await AppDataSource.destroy();
  }
}

migrate().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`❌ Migration failed: ${message}`);
  process.exit(1);
});
