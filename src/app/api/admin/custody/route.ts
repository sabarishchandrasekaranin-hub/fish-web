import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { CustodyRecordModel, Item } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("overview:read");
    await connectDatabase();
    const records = await CustodyRecordModel.find().sort({ createdAt: -1 }).limit(100).populate("actorId", "name").lean();
    const items = await Item.find({ _id: { $in: records.map((record) => record.itemId) } }).select("title category status").lean();
    const itemMap = new Map(items.map((item) => [item._id.toString(), { title: item.title, category: item.category, status: item.status }]));
    return Response.json({
      records: records.map((record) => ({
        id: record._id.toString(),
        action: record.action,
        location: record.location,
        note: record.note,
        createdAt: record.createdAt.toISOString(),
        actor: typeof record.actorId === "object" && record.actorId !== null && "name" in record.actorId ? String(record.actorId.name) : "Campus staff",
        item: itemMap.get(record.itemId.toString()) ?? null,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
