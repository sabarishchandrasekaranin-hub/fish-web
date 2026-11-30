import { createHash, randomUUID } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { databaseUrl, isPostgresUrl } from "../src/lib/server/sqlite-url.mjs";

const demoFlag = process.argv.includes("--demo");
if (!demoFlag && isPostgresUrl()) {
  console.info("PostgreSQL database configured; skipping local SQLite file setup.");
  process.exit(0);
}

const url = demoFlag
  ? databaseUrl(process.env.DEMO_DATABASE_URL || "file:./.data/campus-demo.sqlite")
  : databaseUrl();
const path = url.slice(5).split("?")[0];
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
const database = new DatabaseSync(path);
chmodSync(path, 0o600);

try {
  database.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; BEGIN IMMEDIATE");
  database.exec(`
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "checksum" TEXT NOT NULL,
      "finished_at" DATETIME,
      "migration_name" TEXT NOT NULL,
      "logs" TEXT,
      "rolled_back_at" DATETIME,
      "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )
  `);
  const hasApplied = database.prepare(`
    SELECT checksum FROM "_prisma_migrations"
    WHERE migration_name = ? AND rolled_back_at IS NULL AND finished_at IS NOT NULL
  `);
  const markApplied = database.prepare(`
    INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at, applied_steps_count)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP, 1)
  `);
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  for (const entry of readdirSync(migrations, { withFileTypes: true }).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const sql = readFileSync(new URL(join(entry.name, "migration.sql"), migrations), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const applied = hasApplied.get(entry.name);
    if (applied) {
      if (applied.checksum !== checksum) throw new Error(`Applied migration ${entry.name} has changed.`);
      continue;
    }
    database.exec(sql);
    markApplied.run(randomUUID(), checksum, entry.name);
    console.info(`Applied ${entry.name}.`);
  }
  database.exec("COMMIT");
} finally {
  database.close();
}
