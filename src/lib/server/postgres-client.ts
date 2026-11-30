import "server-only";

import { Prisma as PostgresPrisma, PrismaClient as PostgresPrismaClient } from "@fish-web/postgres-client";
import type { Prisma } from "@prisma/client";
import type { CampusDatabaseAdapter, CampusTransactionAdapter, PrismaTable } from "./campus-db-types";

function wrapPostgresTransaction(tx: PostgresPrisma.TransactionClient): CampusTransactionAdapter {
  const delegates = tx as unknown as Record<string, PrismaTable>;
  return {
    table: (delegateName) => delegates[delegateName],
    queryRaw: <T = unknown>(query: Prisma.Sql) =>
      tx.$queryRaw<T>(PostgresPrisma.sql(query.strings, ...query.values)),
  };
}

export function createPostgresAdapter(datasourceUrl: string): CampusDatabaseAdapter {
  const client = new PostgresPrismaClient({ datasourceUrl });
  const base = wrapPostgresTransaction(client);
  return {
    ...base,
    connect: () => client.$connect(),
    healthCheck: async () => {
      await client.$queryRaw`SELECT 1`;
    },
    seedCatalogIfMissing: async (categories, locations, makeId) => {
      const [activeCategories, locationsCount] = await Promise.all([
        client.category.findMany({ where: { active: true }, select: { name: true } }),
        client.campusLocation.count(),
      ]);
      const activeSet = new Set(activeCategories.map((entry) => entry.name));
      const missingCanonical = categories.filter((name) => !activeSet.has(name));
      const hasStrayActive = activeCategories.some(
        (entry) => !(categories as readonly string[]).includes(entry.name),
      );
      if (missingCanonical.length === 0 && !hasStrayActive && locationsCount > 0) return;

      await client.$transaction([
        ...(missingCanonical.length > 0 || hasStrayActive
          ? [
              ...categories.map((name) =>
                client.category.upsert({ where: { name }, update: { active: true }, create: { id: makeId(), name, active: true } }),
              ),
              client.category.updateMany({
                where: { name: { notIn: [...categories] }, active: true },
                data: { active: false },
              }),
            ]
          : []),
        ...(locationsCount > 0
          ? []
          : locations.map((name) =>
              client.campusLocation.upsert({ where: { name }, update: {}, create: { id: makeId(), name, active: true } }),
            )),
      ]);
    },
    runInTransaction: (action, options) =>
      client.$transaction((tx) => action(wrapPostgresTransaction(tx)), options),
  };
}
