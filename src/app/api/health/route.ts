import { connectDatabase } from "@/lib/server/db";
import { activeDatabaseEngine, sqliteClient } from "@/lib/server/sqlite-store";

export async function GET() {
  try {
    await connectDatabase();
    const db = sqliteClient();
    await db.$queryRaw`SELECT 1`;
    return Response.json(
      {
        ok: true,
        database: activeDatabaseEngine(),
        blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      },
      { status: 200 },
    );
  } catch {
    return Response.json({ ok: false, error: "Database unavailable" }, { status: 503 });
  }
}
