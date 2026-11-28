import { Types } from "mongoose";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { CampusLocation, Category } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function PATCH(request: Request, { params }: { params: Promise<{ type: string; catalogId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("retention:manage");
    const { type, catalogId } = await params;
    if (!Types.ObjectId.isValid(catalogId) || (type !== "category" && type !== "location")) throw new HttpError(404, "Catalog entry not found.");
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || !("active" in body) || typeof body.active !== "boolean") throw new HttpError(400, "Set the entry to active or inactive.");
    await connectDatabase();
    const collection = type === "category" ? Category : CampusLocation;
    const value = await collection.findByIdAndUpdate(catalogId, { $set: { active: body.active } }, { new: true });
    if (!value) throw new HttpError(404, "Catalog entry not found.");
    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, `${type}.${body.active ? "activated" : "deactivated"}`, type, catalogId);
    return Response.json({ entry: { id: value._id.toString(), name: value.name, active: value.active } });
  } catch (error) {
    return jsonError(error);
  }
}
