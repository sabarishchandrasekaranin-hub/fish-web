import { z } from "zod";
import { Types } from "mongoose";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { CampusLocation, CustodyRecordModel, Item } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

const custodySchema = z.object({ location: z.string().trim().min(2).max(100), note: z.string().trim().max(500).optional().default("") });

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const officer = await requirePermission("items:operate");
    const { itemId } = await params;
    if (!Types.ObjectId.isValid(itemId)) throw new HttpError(404, "Item not found.");
    const parsed = custodySchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Choose a valid campus custody location.");
    await connectDatabase();
    if (!await CampusLocation.exists({ name: parsed.data.location, active: true })) throw new HttpError(400, "Choose an active campus location.");
    const item = await Item.findOneAndUpdate(
      { _id: itemId, kind: "found", approvedClaimId: null },
      { $set: { custodyLocation: parsed.data.location } },
      { new: true },
    );
    if (!item) throw new HttpError(404, "This item is not available for a custody update.");
    await CustodyRecordModel.create({
      itemId: item._id,
      action: "moved",
      location: parsed.data.location,
      actorId: new Types.ObjectId(officer.id),
      handoverId: null,
      note: parsed.data.note || null,
    });
    await writeAudit({ id: officer.id, email: officer.email, role: officer.role }, "custody.updated", "item", item._id.toString(), { location: parsed.data.location });
    return Response.json({ item: { id: item._id.toString(), custodyLocation: item.custodyLocation } });
  } catch (error) {
    return jsonError(error);
  }
}
