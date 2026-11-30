import "server-only";

import { Types } from "mongoose";

import { campusLocations, itemCategories } from "@/lib/campus/types";
import { campusDatabaseAdapter } from "@/lib/server/sqlite-store";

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
    throw new DatabaseUnavailableError("Database is unavailable. Check DATABASE_URL (SQLite or PostgreSQL) and schema status.", { cause });
  });
  return globalDatabase.campusDatabaseReady;
}

async function initializeDatabase(): Promise<void> {
  const database = campusDatabaseAdapter();
  await database.connect();
  await database.seedCatalogIfMissing(
    itemCategories,
    campusLocations,
    () => new Types.ObjectId().toHexString(),
  );
}
