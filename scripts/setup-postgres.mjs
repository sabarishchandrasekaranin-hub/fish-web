import { execFileSync } from "node:child_process";
import { databaseUrl, isPostgresUrl } from "../src/lib/server/sqlite-url.mjs";

const url = databaseUrl(
  process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL,
);
if (!isPostgresUrl(url)) {
  throw new Error("DATABASE_URL (or DATABASE_URL_UNPOOLED / POSTGRES_URL) must point to PostgreSQL.");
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

console.log("PostgreSQL schema synced cleanly.");
