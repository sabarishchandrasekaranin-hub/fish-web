import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import { MongoMemoryServer } from "mongodb-memory-server";

const PORT = Number(process.env.MONGO_PORT || 27017);
const DB_PATH = ".data/mongo";

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = createServer();
    socket.once("error", () => resolve(false));
    socket.once("listening", () => {
      socket.close(() => resolve(true));
    });
    socket.listen(port, "127.0.0.1");
  });
}

const available = await isPortOpen(PORT);
if (!available) {
  console.log(`MongoDB or another service is already listening on 127.0.0.1:${PORT}.`);
  process.exit(0);
}

await mkdir(DB_PATH, { recursive: true });
const server = await MongoMemoryServer.create({
  instance: {
    port: PORT,
    ip: "127.0.0.1",
    dbPath: DB_PATH,
    storageEngine: "wiredTiger",
  },
});

console.log(`Local persistent MongoDB started at ${server.getUri()} (data dir: ${DB_PATH})`);
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    await server.stop();
    process.exit(0);
  });
}
setInterval(() => {}, 60_000);
