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
      const [categoriesCount, locationsCount] = await Promise.all([
        client.category.count(),
        client.campusLocation.count(),
      ]);
      if (categoriesCount && locationsCount) return;

      await client.$transaction([
        ...(categoriesCount
          ? []
          : categories.map((name) =>
              client.category.upsert({ where: { name }, update: {}, create: { id: makeId(), name, active: true } }),
            )),
        ...(locationsCount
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
