// Copies the production database into a new, empty PostgreSQL database and upgrades the copy to this
// checkout's schema, without writing to the old database. See docs/runbook-production.md "Moving to a new database".
//
// node scripts/migrate-database.mjs --old <postgres-url> --new <postgres-url> [--check] [--skip-migrate]
//   (or OLD_DATABASE_URL / NEW_DATABASE_URL)
//
// Requires pg_dump, pg_restore and psql on PATH, at least as new as the old server's major version.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const oldUrl = option("--old") ?? process.env.OLD_DATABASE_URL;
const newUrl = option("--new") ?? process.env.NEW_DATABASE_URL;
const checkOnly = args.includes("--check");
const skipMigrate = args.includes("--skip-migrate");
const root = path.resolve(import.meta.dirname, "..");
const migrationsDir = path.join(root, "packages/prisma/src/migrations");

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function mask(url) {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = "***";
    return parsed.toString();
  } catch {
    return "<invalid url>";
  }
}

function identity(url) {
  const parsed = new URL(url);
  return `${parsed.hostname}:${parsed.port || "5432"}/${parsed.pathname.slice(1)}`;
}

// Prisma URLs may carry `?schema=` and Prisma-only options that libpq rejects, so only the connection part is kept.
function libpqUrl(url) {
  const parsed = new URL(url);
  const sslmode = parsed.searchParams.get("sslmode");
  parsed.search = sslmode ? `?sslmode=${sslmode}` : "";
  return parsed.toString();
}

function run(command, commandArgs, { env, input } = {}) {
  const result = spawnSync(command, commandArgs, {
    encoding: "utf8",
    env: { ...process.env, ...env },
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) fail(`${command} could not run: ${result.error.message}`);
  if (result.status !== 0)
    fail(`${command} exited with ${result.status}\n${result.stderr.trim()}`);
  return result.stdout;
}

// Every session on the old database is forced read-only, so a mistake in this script cannot change it.
const readOnly = { PGOPTIONS: "-c default_transaction_read_only=on" };

function query(url, sql, env) {
  return run(
    "psql",
    [libpqUrl(url), "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql],
    { env },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

const queryOld = (sql) => query(oldUrl, sql, readOnly);
const queryNew = (sql) => query(newUrl, sql);

function publicTables(queryFn) {
  return queryFn(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
}

function rowCounts(queryFn, tables) {
  const counts = new Map();
  for (const table of tables) {
    const quoted = `"${table.replaceAll('"', '""')}"`;
    counts.set(table, Number(queryFn(`SELECT count(*) FROM public.${quoted}`)[0]));
  }
  return counts;
}

function serverMajor(queryFn) {
  return Math.floor(Number(queryFn("SHOW server_version_num")[0]) / 10000);
}

function clientMajor(command) {
  const match = run(command, ["--version"]).match(/(\d+)(?:\.\d+)?/);
  return match ? Number(match[1]) : 0;
}

if (!oldUrl || !newUrl)
  fail(
    "Pass --old and --new (or OLD_DATABASE_URL and NEW_DATABASE_URL).",
  );
if (identity(oldUrl) === identity(newUrl))
  fail("--old and --new point at the same database.");

console.log(`Old (read-only): ${mask(oldUrl)}`);
console.log(`New:             ${mask(newUrl)}`);

// 1. Preconditions, all read-only.
const oldMajor = serverMajor(queryOld);
const newMajor = serverMajor(queryNew);
const dumpMajor = clientMajor("pg_dump");
if (dumpMajor < oldMajor)
  fail(`pg_dump ${dumpMajor} is older than the old server (${oldMajor}).`);
if (newMajor < oldMajor)
  fail(
    `The new server (${newMajor}) is older than the old one (${oldMajor}); pg_restore may not load the dump.`,
  );

const oldTables = publicTables(queryOld);
if (!oldTables.includes("_prisma_migrations"))
  fail(
    "The old database has no _prisma_migrations table. Either --old is not the SiruBOT database or it was built with db push; see the runbook.",
  );
const pendingOnOld = queryOld(
  "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL",
);
if (pendingOnOld.length > 0)
  fail(`The old database has unfinished migrations: ${pendingOnOld.join(", ")}`);

const applied = queryOld(
  "SELECT migration_name FROM _prisma_migrations WHERE rolled_back_at IS NULL ORDER BY migration_name",
);
const known = new Set(
  fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name),
);
const unknown = applied.filter((name) => !known.has(name));
if (unknown.length > 0)
  fail(
    `The old database has migrations this checkout does not know: ${unknown.join(", ")}`,
  );
const toApply = [...known].filter((name) => !applied.includes(name)).sort();

const newTables = queryNew(
  "SELECT schemaname || '.' || tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')",
);
if (newTables.length > 0)
  fail(
    `The new database is not empty (${newTables.length} tables). Create a fresh database and try again.`,
  );

const writers = queryOld(
  "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND state <> 'idle'",
)[0];
console.log(
  `\nOld database: PostgreSQL ${oldMajor}, ${oldTables.length} tables, ${applied.length} migrations applied.`,
);
console.log(`New database: PostgreSQL ${newMajor}, empty.`);
console.log(`Migrations to apply after the copy: ${toApply.length}`);
if (Number(writers) > 0)
  console.warn(
    `⚠ ${writers} other active session(s) on the old database. Stop bot, dashboard, data-api and notifier first, or the copy and the row-count check will not match.`,
  );

if (checkOnly) {
  console.log("\n--check: nothing was copied.");
  process.exit(0);
}

// 2. Copy. pg_dump reads one consistent snapshot; restore runs in a single transaction so a failure leaves the new database empty.
const oldCounts = rowCounts(queryOld, oldTables);
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sirubot-db-"));
const dumpFile = path.join(workDir, "old.dump");
try {
  console.log("\nDumping the old database…");
  run(
    "pg_dump",
    [
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      `--file=${dumpFile}`,
      libpqUrl(oldUrl),
    ],
    { env: readOnly },
  );
  console.log("Restoring into the new database…");
  run("pg_restore", [
    "--no-owner",
    "--no-privileges",
    "--exit-on-error",
    "--single-transaction",
    `--dbname=${libpqUrl(newUrl)}`,
    dumpFile,
  ]);
} finally {
  fs.rmSync(workDir, { recursive: true, force: true });
}

// 3. Verify the copy before the schema changes it.
const copiedCounts = rowCounts(queryNew, oldTables);
const mismatches = oldTables.filter(
  (table) => oldCounts.get(table) !== copiedCounts.get(table),
);
for (const table of oldTables)
  console.log(
    `  ${table.padEnd(40)} ${String(oldCounts.get(table)).padStart(10)} → ${String(copiedCounts.get(table)).padStart(10)}`,
  );
if (mismatches.length > 0)
  fail(
    `Row counts differ for ${mismatches.join(", ")}. Something wrote to the old database during the copy; drop the new database, stop every writer and run again.`,
  );
console.log("Row counts match.");

// 4. Bring the copy up to this checkout's schema.
if (skipMigrate) {
  console.log("\n--skip-migrate: run `prisma migrate deploy` against the new database yourself.");
  process.exit(0);
}
console.log("\nApplying migrations to the new database…");
const migrate = spawnSync(
  "yarn",
  ["workspace", "@sirubot/prisma", "migrate:deploy"],
  { cwd: root, stdio: "inherit", env: { ...process.env, DATABASE_URL: newUrl } },
);
if (migrate.status !== 0)
  fail(
    "prisma migrate deploy failed on the new database. The old database is untouched; fix the cause, drop and recreate the new database, and run again.",
  );

const finalTables = publicTables(queryNew);
console.log(
  `\nDone. The new database has ${finalTables.length} tables. Point DATABASE_URL at it and start the apps.`,
);
