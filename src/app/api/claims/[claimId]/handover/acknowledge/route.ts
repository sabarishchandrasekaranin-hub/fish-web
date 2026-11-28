import { Types } from "mongoose";
import { requireUser } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Claim, Handover } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError } from "@/lib/server/security";

export async function POST(request: Request, { params }: { params: Promise<{ claimId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    const { claimId } = await params;
    if (!Types.ObjectId.isValid(claimId)) throw new HttpError(404, "Handover not found.");
    await connectDatabase();
    const claim = await Claim.findOne({ _id: claimId, claimantId: user.id, status: "handover_scheduled" }).select("_id").lean();
    if (!claim) throw new HttpError(404, "Handover not found.");
    const handover = await Handover.findOneAndUpdate(
      { claimId: claim._id, claimantId: user.id, status: "scheduled" },
      { $set: { claimantAcknowledgedAt: new Date() } },
      { new: true },
    ).select("_id").lean();
    if (!handover) throw new HttpError(404, "Handover not found.");
    return Response.json({ acknowledged: true });
  } catch (error) {
    return jsonError(error);
  }
}
