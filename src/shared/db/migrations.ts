/**
 * Typed re-export of the Drizzle-generated migration bundle (drizzle/migrations.js).
 * Regenerate with `npm run db:generate` after changing schema.ts.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const bundle = require('../../../drizzle/migrations.js') as {
  default: MigrationBundle;
};

export interface MigrationBundle {
  journal: { entries: { idx: number; when: number; tag: string; breakpoints: boolean }[] };
  migrations: Record<string, string>;
}

export const migrations: MigrationBundle = bundle.default;
