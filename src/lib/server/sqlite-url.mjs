import { isAbsolute, resolve } from "node:path";

export function databaseUrl(url = process.env.DATABASE_URL || "file:./.data/campus.sqlite") {
  if (!url.startsWith("file:")) throw new Error("DATABASE_URL must point to a SQLite file.");
  const [file, ...query] = url.slice(5).split("?");
  if (!file || file === ":memory:") throw new Error("DATABASE_URL must point to a durable SQLite file.");
  const path = isAbsolute(file) ? file : resolve(file);
  return ["file:" + path, ...query].join("?");
}
