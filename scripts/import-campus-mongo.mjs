import { Prisma, PrismaClient } from "@prisma/client";
import mongoose from "mongoose";
import { prepareRow } from "./sqlite-import-row.mjs";
import { databaseUrl } from "../src/lib/server/sqlite-url.mjs";

const mongoUrl = process.env.MONGODB_URI;
const apply = process.argv.includes("--apply");
const database = new PrismaClient({ datasourceUrl: databaseUrl() });
if (!mongoUrl) throw new Error("Set MONGODB_URI for the existing Campus Lost & Found database.");

const source = new mongoose.mongo.MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });


try {
  await source.connect();
  const oldData = source.db();
  const models = [...Prisma.dmmf.datamodel.models];
  for (const model of models) {
    const count = await oldData.collection(model.dbName).countDocuments({});
    console.info(`${model.dbName}: ${count} documents`);
  }
  if (!apply) {
    console.info("Preview only. Set an empty SQLite DATABASE_URL, run npm run db:setup, and repeat with -- --apply to copy data.");
  } else {
    await database.$transaction(async (transaction) => {
      for (const model of models) {
        const delegate = transaction[model.name.charAt(0).toLowerCase() + model.name.slice(1)];
        if (await delegate.count()) {
          throw new Error(`Destination already contains data in ${model.dbName}. Import into an empty SQLite database.`);
        }
        const pending = [];
        let copied = 0;
        for await (const document of oldData.collection(model.dbName).find({})) {
          pending.push(prepareRow(model, document));
          if (pending.length < 50) continue;
          copied += (await delegate.createMany({ data: pending.splice(0) })).count;
        }
        if (pending.length) copied += (await delegate.createMany({ data: pending })).count;
        if (await delegate.count() !== copied) throw new Error(`Copy verification failed for ${model.dbName}.`);
      }
    }, { timeout: 120000 });
    console.info("SQLite import completed. The MongoDB source was read only.");
  }
} finally {
  await Promise.all([source.close(), database.$disconnect()]);
}
