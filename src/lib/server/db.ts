import "server-only";

import { Types } from "mongoose";

import { campusLocations, itemCategories } from "@/lib/campus/types";
import { sqliteClient } from "@/lib/server/sqlite-store";

const globalDatabase = globalThis as typeof globalThis & {
  campusDatabaseReady?: Promise<void>;
};

export class DatabaseUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DatabaseUnavailableError";
  }
}

export async function connectDatabase(): Promise<void> {
  globalDatabase.campusDatabaseReady ??= initializeDatabase().catch((cause: unknown) => {
    globalDatabase.campusDatabaseReady = undefined;
    throw new DatabaseUnavailableError("SQLite is unavailable. Run npm run db:setup and check DATABASE_URL and SQLite file permissions.", { cause });
  });
  return globalDatabase.campusDatabaseReady;
}

async function initializeDatabase(): Promise<void> {
  const database = sqliteClient();
  await database.$connect();
  const [categories, locations] = await Promise.all([
    database.category.count(),
    database.campusLocation.count(),
  ]);
  if (categories && locations) return;

  // Fresh databases need catalog choices but should contain no demo accounts or reports.
  await database.$transaction([
    ...(categories ? [] : itemCategories.map((name) => database.category.upsert({
      where: { name },
      update: {},
      create: { id: new Types.ObjectId().toHexString(), name, active: true },
    }))),
    ...(locations ? [] : campusLocations.map((name) => database.campusLocation.upsert({
      where: { name },
      update: {},
      create: { id: new Types.ObjectId().toHexString(), name, active: true },
    }))),
  ]);
}
