import { spawn, spawnSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { chownSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { PrismaClient } from "@prisma/client";
import mongoose from "mongoose";
import { databaseUrl } from "../src/lib/server/sqlite-url.mjs";
import { seedCampusDatabase } from "./seed-campus-lib.mjs";

const resolvedDbUrl = databaseUrl(process.env.DATABASE_URL || "file:/data/campus.sqlite");
process.env.DATABASE_URL = resolvedDbUrl;

const dbFile = resolvedDbUrl.slice(5).split("?")[0];
const uploadDir = process.env.UPLOAD_DIR || "/data/uploads";

function chownRecursive(targetPath, uid, gid) {
  if (!existsSync(targetPath)) return;
  try {
    chownSync(targetPath, uid, gid);
    const stat = statSync(targetPath);
    if (stat.isDirectory()) {
      for (const entry of readdirSync(targetPath)) {
        chownRecursive(join(targetPath, entry), uid, gid);
      }
    }
  } catch (err) {
    console.warn(`Could not adjust permissions on ${targetPath}:`, err instanceof Error ? err.message : err);
  }
}

mkdirSync(dirname(dbFile), { recursive: true, mode: 0o700 });
mkdirSync(uploadDir, { recursive: true, mode: 0o700 });

// When running on hosts that mount fresh volumes as root (e.g., RAILWAY_RUN_UID=0),
// hand ownership to the unprivileged `node` user (UID/GID 1000) and drop privileges.
if (typeof process.getuid === "function" && process.getuid() === 0) {
  chownRecursive(dirname(dbFile), 1000, 1000);
  chownRecursive(uploadDir, 1000, 1000);
  chownRecursive("/app/data", 1000, 1000);
  if (typeof process.setgid === "function") process.setgid(1000);
  if (typeof process.setuid === "function") process.setuid(1000);
}

const setup = spawnSync(process.execPath, ["scripts/setup-sqlite.mjs"], {
  stdio: "inherit",
  env: process.env,
});
if (setup.status !== 0) {
  process.exit(setup.status ?? 1);
}

function hashAdminPassword(password) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

if (process.env.SEED_DEMO_ON_EMPTY === "1" || (process.env.CAMPUS_ADMIN_EMAIL && process.env.CAMPUS_ADMIN_PASSWORD)) {
  const prisma = new PrismaClient({ datasourceUrl: resolvedDbUrl });
  try {
    if (process.env.SEED_DEMO_ON_EMPTY === "1") {
      const users = await prisma.user.count();
      if (users === 0) {
        const encKey = process.env.DATA_ENCRYPTION_KEY;
        const authSecret = process.env.AUTH_SECRET;
        if (encKey && authSecret) {
          const disableDefaultCredentials = process.env.ALLOW_DEMO_DEFAULT_LOGINS !== "1";
          const res = await seedCampusDatabase(resolvedDbUrl, encKey, authSecret, { disableDefaultCredentials });
          console.log(
            `Seeded synthetic demo database: ${res.items} items, ${res.claims} claims, ${res.accounts} accounts (default passwords disabled: ${disableDefaultCredentials}).`,
          );
        } else {
          console.warn("SEED_DEMO_ON_EMPTY=1 skipped: AUTH_SECRET or DATA_ENCRYPTION_KEY missing.");
        }
      }
    }

    const adminEmail = process.env.CAMPUS_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.CAMPUS_ADMIN_PASSWORD;
    if (adminEmail && adminPassword) {
      if (adminPassword.length < 12 || !/[0-9]/.test(adminPassword)) {
        console.warn("CAMPUS_ADMIN_PASSWORD skipped: must be at least 12 characters and include a digit.");
      } else {
        await prisma.user.upsert({
          where: { email: adminEmail },
          update: {
            passwordHash: hashAdminPassword(adminPassword),
            role: "admin",
            disabledAt: null,
          },
          create: {
            id: new mongoose.Types.ObjectId().toHexString(),
            name: "Fish Web Administrator",
            email: adminEmail,
            passwordHash: hashAdminPassword(adminPassword),
            role: "admin",
            consentVersion: "DPDP-2026.1",
            consentAcceptedAt: new Date(),
          },
        });
        console.log("Configured administrator account ensured.");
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
