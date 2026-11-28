import { Types } from "mongoose";
import { confirmHandoverSchema } from "@/lib/campus/validation";
import { requirePermission } from "@/lib/server/auth";
import { otpFingerprint } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { sendCampusMail } from "@/lib/server/mailer";
import { Claim, CustodyRecordModel, Handover, Item, Notification, TrackSubscription } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, requestIdentity, writeAudit } from "@/lib/server/security";

export async function POST(request: Request, { params }: { params: Promise<{ handoverId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const officer = await requirePermission("handovers:confirm");
    await enforceRateLimit("handover-confirm", officer.id, 30, 60 * 60 * 1000);
    const { handoverId } = await params;
    if (!Types.ObjectId.isValid(handoverId)) throw new HttpError(404, "Handover not found.");
    await enforceRateLimit("handover-code", `${await requestIdentity()}:${handoverId}`, 8, 15 * 60 * 1000);
    const parsed = confirmHandoverSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Enter the six-digit code shown by the claimant.");
    await connectDatabase();

    const handover = await Handover.findOne({ _id: handoverId, status: "scheduled" }).select("+otpHash +otpExpiresAt");
    if (!handover || handover.otpExpiresAt <= new Date()) throw new HttpError(410, "This handover code has expired.");

    if (officer.role !== "admin" && officer.role !== "verifier" && !handover.assignedSecurityId.equals(officer.id)) {
      throw new HttpError(403, "Only the assigned staff officer, verifier, or admin can confirm this handover.");
    }
    if (!handover.claimantAcknowledgedAt) {
      throw new HttpError(409, "The claimant has not acknowledged the scheduled handover.");
    }
    if (otpFingerprint(parsed.data.otp) !== handover.otpHash) {
      throw new HttpError(401, "The handover code is incorrect.");
    }

    const completed = await Handover.findOneAndUpdate(
      { _id: handover._id, status: "scheduled", otpHash: otpFingerprint(parsed.data.otp), otpExpiresAt: { $gt: new Date() } },
      { $set: { status: "completed", confirmedBy: officer.id, confirmedAt: new Date() } },
      { new: true },
    );
    if (!completed) throw new HttpError(409, "This handover has already been confirmed or cancelled.");

    const item = await Item.findOneAndUpdate(
      { _id: handover.itemId, approvedClaimId: handover.claimId },
      { $set: { status: "collected", returnedAt: new Date() } },
      { new: true },
    );
    if (!item) {
      await Handover.updateOne({ _id: handover._id, status: "completed" }, { $set: { status: "scheduled", confirmedBy: null, confirmedAt: null } });
      throw new HttpError(409, "The item is no longer available for this handover.");
    }

    const claim = await Claim.findOneAndUpdate({ _id: handover.claimId, status: "handover_scheduled" }, { $set: { status: "completed" } }, { new: true });
    if (!claim) {
      throw new HttpError(409, "Claim state changed before completion.");
    }

    await CustodyRecordModel.create({
      itemId: item._id,
      action: "returned",
      location: handover.custodyLocation,
      actorId: new Types.ObjectId(officer.id),
      handoverId: handover._id,
      note: "Supervised handover confirmed with 6-digit one-time code.",
    });

    await Notification.create({
      userId: handover.claimantId,
      kind: "handover_completed",
      message: `Your item “${item.title}” (${item.referenceCode}) has been collected and marked returned.`,
      href: "/dashboard",
    });

    const subs = await TrackSubscription.find({ referenceCode: item.referenceCode, active: true }).lean();
    for (const sub of subs) {
      void sendCampusMail({
        to: sub.email,
        subject: `${item.referenceCode} Returned & Collected`,
        text: `Item ${item.referenceCode} (${item.title}) has been collected at ${handover.custodyLocation}.`,
        category: "status_update",
      });
    }

    await writeAudit(
      { id: officer.id, email: officer.email, role: officer.role },
      "handover.completed",
      "handover",
      handover._id.toString(),
      { claimId: handover.claimId.toString(), itemId: item._id.toString() },
    );

    return Response.json({ handover: { id: handover._id.toString(), status: "completed", itemStatus: "collected" } });
  } catch (error) {
    return jsonError(error);
  }
}
