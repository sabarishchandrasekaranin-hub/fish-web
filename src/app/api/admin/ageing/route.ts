import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Item, RetentionConfig } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("disposals:review");
    await connectDatabase();
    const retention = await RetentionConfig.findOne({ key: "default" }).lean();
    const days = retention?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const before = new Date(Date.now() - days * 86_400_000);
    const items = await Item.find({
      kind: "found",
      status: { $in: ["reported", "listed", "match_suggested", "expired", "found"] },
      occurredAt: { $lt: before },
      approvedClaimId: null,
    })
      .sort({ occurredAt: 1 })
      .limit(100)
      .lean();
    return Response.json({
      days,
      items: items.map((item) => ({
        id: item._id.toString(),
        referenceCode: item.referenceCode,
        title: item.title,
        category: item.category,
        location: item.location,
        occurredAt: item.occurredAt.toISOString(),
        ageDays: Math.floor((Date.now() - item.occurredAt.getTime()) / 86_400_000),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
