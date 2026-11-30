import { execFileSync } from "node:child_process";
import { databaseUrl, isPostgresUrl } from "../src/lib/server/sqlite-url.mjs";

const url = databaseUrl();
if (!isPostgresUrl(url)) {
  throw new Error("DATABASE_URL (or POSTGRES_PRISMA_URL / POSTGRES_URL) must point to a PostgreSQL database.");
}

execFileSync(
  "npx",
  ["prisma", "generate", "--schema", "prisma/schema.postgres.prisma"],
  { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } },
);

execFileSync(
  "npx",
  ["prisma", "db", "push", "--schema", "prisma/schema.postgres.prisma", "--skip-generate"],
  { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } },
);

console.log("PostgreSQL schema pushed cleanly.");
