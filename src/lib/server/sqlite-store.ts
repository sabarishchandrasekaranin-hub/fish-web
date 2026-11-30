import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, PrismaClient } from "@prisma/client";
import { Types, type Model } from "mongoose";
import type {
  CampusDatabaseAdapter,
  CampusTransactionAdapter,
  Predicate,
  PrismaTable,
  Projection,
  QueryArguments,
  Row,
} from "./campus-db-types";
import { createPostgresAdapter } from "./postgres-client";
import { databaseUrl, isPostgresUrl } from "./sqlite-url.mjs";

type ModelName = (typeof Prisma.ModelName)[keyof typeof Prisma.ModelName];

interface Update {
  $set?: Row;
  $setOnInsert?: Row;
  $inc?: Record<string, number>;
}

interface WriteOptions {
  new?: boolean;
  upsert?: boolean;
}

const globalClient = globalThis as typeof globalThis & {
  campusAdapter?: CampusDatabaseAdapter;
  campusAdapterUrl?: string;
};
const transactionContext = new AsyncLocalStorage<CampusTransactionAdapter>();

function wrapSqliteTransaction(tx: Prisma.TransactionClient): CampusTransactionAdapter {
  const delegates = tx as unknown as Record<string, PrismaTable>;
  return {
    table: (delegateName) => delegates[delegateName],
    queryRaw: <T = unknown>(query: Prisma.Sql) => tx.$queryRaw<T>(query),
  };
}

function createSqliteAdapter(datasourceUrl: string): CampusDatabaseAdapter {
  const client = new PrismaClient({ datasourceUrl });
  const base = wrapSqliteTransaction(client);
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
      client.$transaction((tx) => action(wrapSqliteTransaction(tx)), options),
  };
}

export function activeDatabaseEngine(): "postgresql" | "sqlite" {
  return isPostgresUrl() ? "postgresql" : "sqlite";
}

export function campusDatabaseAdapter(): CampusDatabaseAdapter {
  const url = databaseUrl();
  if (!globalClient.campusAdapter || globalClient.campusAdapterUrl !== url) {
    globalClient.campusAdapterUrl = url;
    globalClient.campusAdapter = isPostgresUrl(url)
      ? createPostgresAdapter(url)
      : createSqliteAdapter(url);
  }
  return globalClient.campusAdapter;
}

export function campusDatabase(): CampusTransactionAdapter {
  return transactionContext.getStore() ?? campusDatabaseAdapter();
}

export function campusTransaction<T>(action: () => Promise<T>): Promise<T> {
  if (transactionContext.getStore()) return action();
  return campusDatabaseAdapter().runInTransaction(
    (transaction) => transactionContext.run(transaction, action),
    { maxWait: 5000, timeout: 10000 },
  );
}

function table(name: ModelName): PrismaTable {
  const delegate = name.charAt(0).toLowerCase() + name.slice(1);
  return campusDatabase().table(delegate);
}

function column(key: string): string {
  return key === "_id" ? "id" : key;
}

function jsonValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (Array.isArray(value)) return value.map(jsonValue);
  if (value && typeof value === "object") {
    if ("toObject" in value && typeof (value as { toObject?: () => unknown }).toObject === "function") {
      return jsonValue((value as { toObject: () => unknown }).toObject());
    }
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, jsonValue(child)]));
  }
  return value;
}

function scalar(value: unknown): unknown {
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (Array.isArray(value)) return value.map(scalar);
  return value;
}

const comparisonOperators: Record<string, string> = {
  $in: "in",
  $nin: "notIn",
  $ne: "not",
  $gt: "gt",
  $gte: "gte",
  $lt: "lt",
  $lte: "lte",
};

function literalSearch(source: string) {
  const exact = source.startsWith("^") && source.endsWith("$") && !source.endsWith("\\$");
  const escaped = exact ? source.slice(1, -1) : source;
  return { exact, value: escaped.replace(/\\(.)/g, "$1") };
}

function duplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "P2002";
}

class CampusQuery<T> implements PromiseLike<T> {
  #sort: Record<string, unknown> = {};
  #selection = "";
  #limit: number | undefined;
  #skip: number | undefined;
  #lean = false;
  #related: { field: string; selection: string } | undefined;

  constructor(
    private readonly execute: (query: QueryArguments, selection: string, lean: boolean, related?: { field: string; selection: string }) => Promise<T>,
  ) {}

  sort(sort: Record<string, unknown>) {
    this.#sort = sort;
    return this;
  }

  select(selection: string) {
    this.#selection = selection;
    return this;
  }

  limit(limit: number) {
    this.#limit = limit;
    return this;
  }

  skip(skip: number) {
    this.#skip = skip;
    return this;
  }

  populate(field: string, selection: string) {
    this.#related = { field, selection };
    return this;
  }

  lean() {
    this.#lean = true;
    return this;
  }

  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const orderBy = Object.entries(this.#sort).map(([key, direction]) => {
      if (direction !== 1 && direction !== -1) throw new Error("Invalid campus database sort direction.");
      return { [column(key)]: direction === 1 ? "asc" : "desc" };
    });
    return this.execute(
      { ...(orderBy.length ? { orderBy } : {}), take: this.#limit, skip: this.#skip },
      this.#selection,
      this.#lean,
      this.#related,
    ).then(onfulfilled, onrejected);
  }
}

// The route handlers retain their existing document interfaces. Prisma performs all
// I/O. The legacy schemas still apply defaults, validation and private-field selection.
export function sqliteModel<T>(name: ModelName, shape: Model<T>): Model<T> {
  const model = Prisma.dmmf.datamodel.models.find((entry) => entry.name === name);
  if (!model) throw new Error(`Campus database schema is missing ${name}.`);
  const fields = new Map(model.fields.map((field) => [field.name, field]));
  const tableName = model.dbName ?? name;

  function data(values: Row) {
    return Object.fromEntries(
      Object.entries(values).flatMap(([key, value]) => {
        const field = fields.get(column(key));
        if (!field || value === undefined) return [];
        return [[field.name, field.type === "Json" ? jsonValue(value) : scalar(value)]];
      }),
    );
  }

  async function where(filter: Row): Promise<Predicate> {
    const entries = await Promise.all(Object.entries(filter).map(async ([key, value]) => {
      if (key === "$or" || key === "$and") {
        if (!Array.isArray(value)) throw new Error("Invalid campus database logical condition.");
        return [key === "$or" ? "OR" : "AND", await Promise.all(value.map((branch) => where(branch as Row)))];
      }
      const fieldName = column(key);
      if (!fields.has(fieldName)) throw new Error(`Unknown ${name} condition: ${key}`);
      if (value instanceof RegExp || (value && typeof value === "object" && "$regex" in value)) {
        const regex = value instanceof RegExp ? value : new RegExp(String(value.$regex), "$options" in value ? String(value.$options) : "");
        const { exact, value: search } = literalSearch(regex.source);
        if (activeDatabaseEngine() === "postgresql") {
          const mode = regex.ignoreCase ? { mode: "insensitive" as const } : {};
          return [fieldName, exact ? { equals: search, ...mode } : { contains: search, ...mode }];
        }
        const fieldSql = Prisma.raw(`"${fieldName}"`);
        const searchField = regex.ignoreCase ? Prisma.sql`lower(${fieldSql})` : fieldSql;
        const searchText = regex.ignoreCase ? Prisma.sql`lower(${search})` : Prisma.sql`${search}`;
        const matches = exact ? Prisma.sql`${searchField} = ${searchText}` : Prisma.sql`instr(${searchField}, ${searchText}) > 0`;
        const source = Prisma.raw(`"${tableName}"`);
        const ids = await campusDatabase().queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM ${source} WHERE ${matches}`,
        );
        return ["id", { in: ids.map(({ id }) => id) }];
      }
      if (value !== null && typeof value === "object" && !(value instanceof Date) && !(value instanceof Types.ObjectId) && !Array.isArray(value)) {
        return [fieldName, Object.fromEntries(Object.entries(value).map(([operator, operand]) => {
          const prismaOperator = comparisonOperators[operator];
          if (!prismaOperator) throw new Error(`Unknown campus database operator: ${operator}`);
          return [prismaOperator, scalar(operand)];
        }))];
      }
      return [fieldName, scalar(value)];
    }));
    return entries.length ? { AND: entries.map(([field, condition]) => ({ [String(field)]: condition })) } : {};
  }

  function projection(selection: string): Projection {
    const selections = selection.trim().split(/\s+/).filter(Boolean);
    const explicitlyIncluded = new Set(selections.filter((field) => !field.startsWith("+") && !field.startsWith("-")).map(column));
    const forcedInclusions = new Set(selections.filter((field) => field.startsWith("+")).map((field) => column(field.slice(1))));
    const exclusions = new Set(selections.filter((field) => field.startsWith("-")).map((field) => column(field.slice(1))));
    const selected: Projection = {};
    for (const field of fields.keys()) {
      const path = shape.schema.path(field === "id" ? "_id" : field);
      if (exclusions.has(field)) continue;
      if (field === "id" || forcedInclusions.has(field) || explicitlyIncluded.has(field) || (!explicitlyIncluded.size && path?.options.select !== false)) {
        selected[field] = true;
      }
    }
    return selected;
  }

  function materialize(row: Row, lean: boolean) {
    const { id, ...values } = row;
    const omitted = Object.fromEntries([...fields.keys()].filter((field) => field !== "id" && !(field in row)).map((field) => [field, 0]));
    const document = shape.hydrate({ _id: id, ...values }, omitted);
    if (lean) return document.toObject();

    Object.defineProperty(document, "save", {
      value: async () => {
        await document.validate();
        const changed = new Set(document.modifiedPaths().map((field) => field.split(".")[0]));
        if (!changed.size) return document;
        const changes = data(Object.fromEntries([...changed].map((field) => [field, document.get(field)])));
        const before = document.get("updatedAt");
        const condition = { id, ...(before instanceof Date ? { updatedAt: before } : {}) };
        const [updated] = await table(name).updateManyAndReturn({ where: condition, data: changes });
        if (!updated) throw new Error("The campus record changed before it could be saved.");
        if (updated.updatedAt) document.set("updatedAt", updated.updatedAt);
        return document;
      },
    });
    return document;
  }

  async function addRelated(rows: Row[], field: string, selection: string) {
    if (field !== "actorId") throw new Error(`Unknown campus database relationship: ${field}`);
    const ids = rows.flatMap((row) => (typeof row[field] === "string" ? [row[field]] : []));
    const select: Projection = Object.fromEntries(selection.split(/\s+/).filter(Boolean).map((key) => [column(key), true]));
    const users = await table("User").findMany({ where: { id: { in: ids } }, select: { ...select, id: true } });
    const usersById = new Map(users.map(({ id, ...user }) => [id, { _id: new Types.ObjectId(String(id)), ...user }]));
    return rows.map((row) => ({
      ...(materialize(row, true) as Row),
      [field]: usersById.get(row[field]) ?? null,
    }));
  }

  function read(filter = {}, multiple = false) {
    return new CampusQuery(async (query, selection, lean, related) => {
      const args = { ...query, where: await where(filter), select: projection(selection) };
      if (multiple) {
        const rows = await table(name).findMany(args);
        return related ? addRelated(rows, related.field, related.selection) : rows.map((row) => materialize(row, lean));
      }
      const row = await table(name).findFirst(args);
      return row && materialize(row, lean);
    });
  }

  async function validateRow(values: Row) {
    const document = new shape(values);
    await document.validate();
    return data(document.toObject({ minimize: false }) as Row);
  }

  async function createRow(values: Row) {
    try {
      return await table(name).create({ data: await validateRow(values) });
    } catch (error) {
      if (duplicateKey(error)) throw Object.assign(new Error("This campus record already exists."), { code: 11000 });
      throw error;
    }
  }

  async function change(filter: Row, update: Update, options: WriteOptions = {}) {
    const conditions = await where(filter);
    const changes = {
      ...data(update.$set ?? {}),
      ...Object.fromEntries(Object.entries(update.$inc ?? {}).map(([key, amount]) => [column(key), { increment: amount }])),
    };
    const current = await table(name).findFirst({ where: conditions });
    if (current) {
      if (!Object.keys(changes).length) return { row: current, modifiedCount: 0 };
      const [updated] = await table(name).updateManyAndReturn({ where: { AND: [conditions, { id: current.id }] }, data: changes });
      return { row: options.new ? updated : updated && current, modifiedCount: Number(Boolean(updated)) };
    }
    if (!options.upsert) return { row: null, modifiedCount: 0 };
    const filterValues = Object.fromEntries(Object.entries(filter).filter(([, value]) => value === null || typeof value !== "object" || value instanceof Date || value instanceof Types.ObjectId));
    try {
      const row = await createRow({ ...filterValues, ...update.$setOnInsert, ...update.$set });
      return { row: options.new ? row : null, modifiedCount: 0 };
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === 11000) {
        if (await table(name).findFirst({ where: conditions, select: { id: true } })) {
          return change(filter, update, { ...options, upsert: false });
        }
      }
      throw error;
    }
  }

  function changeOne(filter: Row, update: Update, options: WriteOptions) {
    return new CampusQuery(async (_, selection, lean) => {
      const { row } = await change(filter, update, options);
      if (!row) return null;
      const selected = projection(selection);
      return materialize(Object.fromEntries(Object.entries(row).filter(([key]) => selected[key])), lean);
    });
  }

  async function aggregate(stages: Row[]) {
    const group = stages.find((stage) => "$group" in stage)?.$group as Row | undefined;
    const key = String(group?._id ?? "").slice(1);
    if (!fields.has(key) || (group?.count as Row | undefined)?.$sum !== 1) throw new Error("Unsupported campus database aggregation.");
    const filter = (stages.find((stage) => "$match" in stage)?.$match ?? {}) as Row;
    const limit = stages.find((stage) => "$limit" in stage)?.$limit;
    const sorted = stages.some((stage) => "$sort" in stage);
    const counts = await table(name).groupBy({
      by: [key],
      where: await where(filter),
      _count: { [key]: true },
      ...(sorted ? { orderBy: { _count: { [key]: "desc" } } } : {}),
      ...(typeof limit === "number" ? { take: limit } : {}),
    });
    return counts.map((entry) => ({ _id: entry[key], count: (entry._count as Row)[key] }));
  }

  return {
    find: (filter?: Row) => read(filter, true),
    findOne: (filter?: Row) => read(filter),
    findById: (id: unknown) => read({ _id: id }),
    countDocuments: async (filter: Row = {}) => table(name).count({ where: await where(filter) }),
    exists: async (filter: Row) => table(name).findFirst({ where: await where(filter), select: { id: true } }),
    create: async (values: Row) => materialize(await createRow(values), false),
    insertMany: async (values: Row[]) => {
      if (!values.length) return [];
      const rows = await table(name).createManyAndReturn({ data: await Promise.all(values.map(validateRow)) });
      return rows.map((row) => materialize(row, false));
    },
    updateOne: (filter: Row, update: Update, options?: WriteOptions) => change(filter, update, options),
    updateMany: async (filter: Row, update: Update) => ({
      modifiedCount: (await table(name).updateMany({ where: await where(filter), data: data(update.$set ?? {}) })).count,
    }),
    findOneAndUpdate: changeOne,
    findByIdAndUpdate: (id: unknown, update: Update, options: WriteOptions) => changeOne({ _id: id }, update, options),
    deleteOne: async (filter: Row) => {
      const row = await table(name).findFirst({ where: await where(filter), select: { id: true } });
      const result = row && await table(name).deleteMany({ where: { AND: [await where(filter), { id: row.id }] } });
      return { deletedCount: result?.count ?? 0 };
    },
    deleteMany: async (filter: Row) => ({ deletedCount: (await table(name).deleteMany({ where: await where(filter) })).count }),
    aggregate,
  } as unknown as Model<T>;
}
