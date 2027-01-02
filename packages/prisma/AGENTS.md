# prisma agent instructions (`packages/prisma`)

Repo-wide rules live in the root `AGENTS.md`. Paths are relative to `packages/prisma/`. More conventions are in the `repo-infra` skill.

- One PostgreSQL schema for bot, dashboard, data-api, notifier and crawler: `src/schema.prisma`, migrations in `src/migrations/`. Each app builds its own client with the PrismaPg adapter (`docs/architecture.md` §8 lists the models and their writers).
- `yarn generate` (root) must run before any typecheck or build, and again after every schema change.
- Schema change: edit `src/schema.prisma`, then `yarn workspace @sirubot/prisma migrate:dev` to create and apply a migration. Commit the migration folder with the schema. `prisma.config.ts` loads `DATABASE_URL` through `dotenv/config`, so these commands read `packages/prisma/.env` (gitignored).
- Deploy: the bot image runs `prisma migrate deploy` on start and never `db push` (`Dockerfile`), on every branch. A schema change without a migration reaches no environment. Always ship a migration.
- Never use `CREATE INDEX CONCURRENTLY` in a migration. Bots starting together wait on Prisma's advisory lock, which deadlocks with the concurrent build, leaves an invalid index and a failed migration, and stops every bot from starting. A plain `CREATE INDEX` blocks writes only while it builds (about 0.7s for a million `Track` rows).
- CI (`schema-drift` in `.github/workflows/lint.yml`) builds an empty database from the migrations and fails when it differs from `src/schema.prisma`. The two `20251025*` migrations sort before the one that creates `Guild`, so they skip a missing table and `20261222000000_guild_tts_columns` adds their columns.
- Lint covers only `prisma.config.ts` (prettier). There are no tests.
