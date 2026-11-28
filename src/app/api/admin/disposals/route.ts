import { Types } from "mongoose";
import { disposalRequestSchema } from "@/lib/campus/validation";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { DisposalRecordModel, Item, RetentionConfig } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("disposals:review");
    await connectDatabase();
    const records = await DisposalRecordModel.find({ status: { $in: ["requested", "approved"] } }).sort({ createdAt: 1 }).limit(100).lean();
    const items = await Item.find({ _id: { $in: records.map((record) => record.itemId) } }).lean();
    const itemMap = new Map(items.map((item) => [item._id.toString(), item]));
    return Response.json({
      disposals: records.map((record) => {
        const item = itemMap.get(record.itemId.toString());
        return {
          id: record._id.toString(),
          itemId: record.itemId.toString(),
          reason: record.reason,
          status: record.status,
          approvalCount: record.approvals.length,
          createdAt: record.createdAt.toISOString(),
          item: item ? { title: item.title, category: item.category, location: item.location, occurredAt: item.occurredAt.toISOString() } : null,
        };
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("disposals:review");
    const parsed = disposalRequestSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Provide an item and a reason for disposal review.");
    await connectDatabase();
    const [item, retention] = await Promise.all([
      Item.findOne({ _id: parsed.data.itemId, kind: "found", status: { $in: ["reported", "listed", "match_suggested", "expired", "found"] }, approvedClaimId: null }),
      RetentionConfig.findOne({ key: "default" }).lean(),
    ]);
    if (!item) throw new HttpError(404, "This found item is unavailable for disposal review.");
    const days = retention?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    if (item.occurredAt.getTime() > Date.now() - days * 86_400_000) {
      throw new HttpError(409, "This item has not reached its configured retention period.");
    }
    const pending = await DisposalRecordModel.exists({ itemId: item._id, status: { $in: ["requested", "approved"] } });
    if (pending) throw new HttpError(409, "A disposal review is already open for this item.");
    const record = await DisposalRecordModel.create({
      itemId: item._id,
      requestedBy: new Types.ObjectId(admin.id),
      reason: parsed.data.reason,
      approvals: [],
      status: "requested",
      completedAt: null,
    });
    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "disposal.requested", "disposal_record", record._id.toString(), {
      itemId: item._id.toString(),
    });
    return Response.json({ disposal: { id: record._id.toString(), status: record.status } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
