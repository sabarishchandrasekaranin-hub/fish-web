import { Types } from "mongoose";
import { retentionSchema } from "@/lib/campus/validation";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { RetentionConfig } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("retention:manage");
    await connectDatabase();
    const config = await RetentionConfig.findOne({ key: "default" }).lean();
    return Response.json({ days: config?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("retention:manage");
    const parsed = retentionSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Retention must be between 30 and 3,650 days.");
    await connectDatabase();
    await RetentionConfig.findOneAndUpdate(
      { key: "default" },
      { $set: { days: parsed.data.days, updatedBy: new Types.ObjectId(admin.id) }, $setOnInsert: { key: "default" } },
      { new: true, upsert: true },
    );
    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "retention.updated", "retention_config", "default", { days: parsed.data.days });
    return Response.json({ days: parsed.data.days });
  } catch (error) {
    return jsonError(error);
  }
}
