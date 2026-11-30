import { databaseUrl, isPostgresUrl } from "../src/lib/server/sqlite-url.mjs";
import { seedCampusDatabase } from "./seed-campus-lib.mjs";

const url = databaseUrl();
if (!isPostgresUrl(url)) {
  throw new Error("DATABASE_URL must point to PostgreSQL to run seed-postgres-demo.");
}

const result = await seedCampusDatabase(url, process.env.DATA_ENCRYPTION_KEY, process.env.AUTH_SECRET, {
  disableDefaultCredentials: true,
  ifEmpty: true,
});

if (result.skipped) {
  console.log("PostgreSQL database already contains records; synthetic demo seed skipped.");
} else {
  console.log(`Seeded PostgreSQL synthetic demo dataset (default credentials disabled): ${result.items} items, ${result.claims} claims, ${result.accounts} locked accounts.`);
}
