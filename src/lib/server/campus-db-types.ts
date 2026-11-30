import "server-only";

import type { Prisma } from "@prisma/client";

export type Row = Record<string, unknown>;
export type Predicate = Record<string, unknown>;
export type Projection = Record<string, boolean>;
export type QueryArguments = Record<string, unknown>;

export interface PrismaTable {
  findMany(args: QueryArguments): Promise<Row[]>;
  findFirst(args: QueryArguments): Promise<Row | null>;
  count(args: QueryArguments): Promise<number>;
  create(args: QueryArguments): Promise<Row>;
  createManyAndReturn(args: QueryArguments): Promise<Row[]>;
  updateMany(args: QueryArguments): Promise<{ count: number }>;
  updateManyAndReturn(args: QueryArguments): Promise<Row[]>;
  deleteMany(args: QueryArguments): Promise<{ count: number }>;
  groupBy(args: QueryArguments): Promise<Row[]>;
}

export interface CampusTransactionAdapter {
  table(delegateName: string): PrismaTable;
  queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export interface CampusDatabaseAdapter extends CampusTransactionAdapter {
  connect(): Promise<void>;
  healthCheck(): Promise<void>;
  seedCatalogIfMissing(
    categories: readonly string[],
    locations: readonly string[],
    makeId: () => string,
  ): Promise<void>;
  runInTransaction<T>(
    action: (transaction: CampusTransactionAdapter) => Promise<T>,
    options?: { maxWait?: number; timeout?: number },
  ): Promise<T>;
}
