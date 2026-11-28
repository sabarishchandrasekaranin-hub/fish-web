import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { Types } from "mongoose";
import { databaseUrl } from "../src/lib/server/sqlite-url.mjs";

const email = process.env.CAMPUS_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.CAMPUS_ADMIN_PASSWORD;

if (!email || !password) {
  console.error("Set CAMPUS_ADMIN_EMAIL and CAMPUS_ADMIN_PASSWORD before seeding.");
  process.exitCode = 1;
} else if (password.length < 10 || !/[0-9]/.test(password)) {
  console.error("CAMPUS_ADMIN_PASSWORD must be at least 10 characters and include a number.");
  process.exitCode = 1;
} else {
  const database = new PrismaClient({ datasourceUrl: databaseUrl() });
  try {
    const salt = randomBytes(16);
    const derived = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    await database.user.upsert({
      where: { email },
      update: { role: "admin", disabledAt: null },
      create: {
        id: new Types.ObjectId().toHexString(),
        name: "Campus system administrator",
        email,
        passwordHash: `scrypt$32768$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`,
        role: "admin",
      },
    });
    console.log("System administrator account is ready.");
  } catch (error) {
    console.error("Could not seed the system administrator.", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  } finally {
    await database.$disconnect();
  }
}
