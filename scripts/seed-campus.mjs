import { databaseUrl } from "../src/lib/server/sqlite-url.mjs";
import { seedCampusDatabase } from "./seed-campus-lib.mjs";

try {
  const appUrl = databaseUrl();
  const demoUrl = databaseUrl(process.env.DEMO_DATABASE_URL || "file:./.data/campus-demo.sqlite");
  if (appUrl.split("?")[0] === demoUrl.split("?")[0]) {
    throw new Error("The demo database must use a different file from DATABASE_URL.");
  }
  const result = await seedCampusDatabase(demoUrl, process.env.DATA_ENCRYPTION_KEY, process.env.AUTH_SECRET);
  console.log(`Seeded demo SQLite data: ${result.items} items, ${result.claims} claims and ${result.accounts} demo accounts.`);
} catch (error) {
  console.error("Failed to seed demo SQLite database:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
