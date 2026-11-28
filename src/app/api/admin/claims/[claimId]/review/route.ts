import { Types } from "mongoose";
import type { ClaimStatus } from "@/lib/campus/types";
import { reviewSchema } from "@/lib/campus/validation";
import { hasPermission } from "@/lib/campus/permissions";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { sendCampusMail } from "@/lib/server/mailer";
import { Claim, Item, Notification, TrackSubscription } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function POST(request: Request, { params }: { params: Promise<{ claimId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const reviewer = await requirePermission("claims:review");
    const { claimId } = await params;
    if (!Types.ObjectId.isValid(claimId)) throw new HttpError(404, "Claim not found.");
    const parsed = reviewSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Choose a valid review decision.");

    if (parsed.data.decision === "approve" && !hasPermission(reviewer.role, "claims:approve")) {
      throw new HttpError(403, "Only a Verifier or Admin can approve ownership claims.");
    }

    await connectDatabase();
    const claim = await Claim.findById(claimId).select("+verificationScore");
    if (!claim || !["submitted", "under_review", "verification_required"].includes(claim.status)) {
      throw new HttpError(409, "This claim is no longer awaiting review.");
    }

    let nextStatus: ClaimStatus;
    if (parsed.data.decision === "approve") {
      if (claim.verificationScore < 20) {
        throw new HttpError(409, "Verification details score is too low; request extra proof or verify manually.");
      }
      const lock = await Item.findOneAndUpdate(
        {
          _id: claim.itemId,
          status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "found"] },
          approvedClaimId: null,
        },
        { $set: { approvedClaimId: claim._id, status: "approved" } },
        { new: true },
      );
      if (!lock) throw new HttpError(409, "Another claim has already been approved for this item.");
      nextStatus = "approved";
    } else if (parsed.data.decision === "reject") {
      nextStatus = "rejected";
    } else {
      nextStatus = parsed.data.decision;
      await Item.updateOne({ _id: claim.itemId }, { $set: { status: "verifying" } });
    }

    const update = await Claim.updateOne(
      { _id: claim._id, status: claim.status },
      { $set: { status: nextStatus, reviewerId: reviewer.id, reviewNote: parsed.data.note || null, reviewedAt: new Date() } },
    );
    if (update.modifiedCount !== 1) {
      if (parsed.data.decision === "approve") {
        await Item.updateOne({ _id: claim.itemId, approvedClaimId: claim._id }, { $set: { approvedClaimId: null, status: "listed" } });
      }
      throw new HttpError(409, "This claim changed while being reviewed. Refresh and try again.");
    }

    const message =
      nextStatus === "approved"
        ? "Your ownership claim has been approved. Staff will schedule a supervised pickup in My Dashboard."
        : nextStatus === "rejected"
          ? `Your claim was not approved. ${parsed.data.note || "Contact the help desk for further review."}`
          : nextStatus === "verification_required"
            ? "Please add additional identifying proof to continue verification."
            : "Your claim is under verification review by campus staff.";

    await Notification.create({ userId: claim.claimantId, kind: `claim_${nextStatus}`, message, href: "/dashboard" });

    const itemDoc = await Item.findById(claim.itemId).lean();
    if (itemDoc) {
      const subs = await TrackSubscription.find({ referenceCode: itemDoc.referenceCode, active: true }).lean();
      for (const sub of subs) {
        void sendCampusMail({
          to: sub.email,
          subject: `${itemDoc.referenceCode} Status Update: ${nextStatus.replace("_", " ")}`,
          text: `Report ${itemDoc.referenceCode} (${itemDoc.title}) claim status is now ${nextStatus}.`,
          category: "status_update",
        });
      }
    }

    await writeAudit(
      { id: reviewer.id, email: reviewer.email, role: reviewer.role },
      `claim.${nextStatus}`,
      "claim",
      claim._id.toString(),
      { itemId: claim.itemId.toString(), score: claim.verificationScore },
      parsed.data.note || null,
    );

    return Response.json({ claim: { id: claim._id.toString(), status: nextStatus } });
  } catch (error) {
    return jsonError(error);
  }
}
