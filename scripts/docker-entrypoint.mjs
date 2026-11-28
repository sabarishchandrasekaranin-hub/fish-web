import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PrismaClient } from "@prisma/client";
import { databaseUrl } from "../src/lib/server/sqlite-url.mjs";
import { seedCampusDatabase } from "./seed-campus-lib.mjs";

const resolvedDbUrl = databaseUrl(process.env.DATABASE_URL || "file:/data/campus.sqlite");
process.env.DATABASE_URL = resolvedDbUrl;

const dbFile = resolvedDbUrl.slice(5).split("?")[0];
mkdirSync(dirname(dbFile), { recursive: true, mode: 0o700 });
mkdirSync(process.env.UPLOAD_DIR || "/data/uploads", { recursive: true, mode: 0o700 });

const setup = spawnSync(process.execPath, ["scripts/setup-sqlite.mjs"], {
  stdio: "inherit",
  env: process.env,
});
if (setup.status !== 0) {
  process.exit(setup.status ?? 1);
}

if (process.env.SEED_DEMO_ON_EMPTY === "1") {
  const prisma = new PrismaClient({ datasourceUrl: resolvedDbUrl });
  try {
    const users = await prisma.user.count();
    if (users === 0) {
      const encKey = process.env.DATA_ENCRYPTION_KEY;
      const authSecret = process.env.AUTH_SECRET;
      if (encKey && authSecret) {
        const res = await seedCampusDatabase(resolvedDbUrl, encKey, authSecret);
        console.log(`Seeded synthetic demo database: ${res.items} items, ${res.claims} claims, ${res.accounts} demo accounts.`);
      } else {
        console.warn("SEED_DEMO_ON_EMPTY=1 skipped: AUTH_SECRET or DATA_ENCRYPTION_KEY missing.");
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

const child = spawn(process.execPath, ["server.js"], {
  stdio: "inherit",
  env: process.env,
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code) => process.exit(code ?? 0));
