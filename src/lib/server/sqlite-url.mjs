import { isAbsolute, resolve } from "node:path";

export function resolvedDatabaseUrl(url) {
  return (
    url ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    "file:./.data/campus.sqlite"
  );
}

export function isPostgresUrl(url = resolvedDatabaseUrl()) {
  return /^postgres(ql)?:\/\//i.test(url);
}

export function databaseUrl(url = resolvedDatabaseUrl()) {
  if (isPostgresUrl(url)) return url;
  if (!url.startsWith("file:")) throw new Error("DATABASE_URL must point to a SQLite file or PostgreSQL URL.");
  const [file, ...query] = url.slice(5).split("?");
  if (!file || file === ":memory:") throw new Error("DATABASE_URL must point to a durable SQLite file.");
  const path = isAbsolute(file) ? file : resolve(file);
  return ["file:" + path, ...query].join("?");
}
