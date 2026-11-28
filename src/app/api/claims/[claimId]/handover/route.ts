import { randomInt } from "node:crypto";
import { Types } from "mongoose";
import { handoverSchema } from "@/lib/campus/validation";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { decryptText, encryptText, otpFingerprint, randomToken } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { CampusLocation, Claim, Handover, Item, Notification, TrackSubscription, User } from "@/lib/server/models";
import { sendCampusMail } from "@/lib/server/mailer";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function POST(request: Request, { params }: { params: Promise<{ claimId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const staff = await requirePermission("claims:review");
    const { claimId } = await params;
    if (!Types.ObjectId.isValid(claimId)) throw new HttpError(404, "Claim not found.");
    const parsed = handoverSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Choose a campus handover time within the next 14 days.");
    await connectDatabase();
    if (!await CampusLocation.exists({ name: parsed.data.custodyLocation, active: true })) {
      throw new HttpError(400, "Choose an active campus handover location.");
    }
    const claim = await Claim.findOne({ _id: claimId, status: "approved" });
    if (!claim) throw new HttpError(409, "Only approved claims can be scheduled for handover.");

    const item = await Item.findOne({
      _id: claim.itemId,
      approvedClaimId: claim._id,
      status: { $in: ["approved", "listed", "claim_submitted", "verifying", "found"] },
    });
    if (!item) throw new HttpError(409, "The item is not available for a handover.");

    const existing = await Handover.findOne({ claimId: claim._id, status: "scheduled" });
    if (existing) throw new HttpError(409, "A handover is already scheduled for this claim.");

    const securityId = parsed.data.securityId ?? staff.id;
    if (!Types.ObjectId.isValid(securityId)) throw new HttpError(400, "Assign an active campus staff member to this handover.");
    const assignedOfficer = await User.findOne({
      _id: securityId,
      role: { $in: ["staff", "verifier", "admin", "security", "system_admin"] },
      disabledAt: null,
    })
      .select("_id")
      .lean();
    if (!assignedOfficer) throw new HttpError(400, "Choose an active staff or verifier account.");

    const otp = String(randomInt(100000, 1_000_000));
    const encryptedOtp = encryptText(otp);
    const qrToken = `QR-${randomToken().slice(0, 14)}`;
    const expiresAt = new Date(parsed.data.scheduledAt.getTime() + 4 * 60 * 60 * 1000);

    let handover;
    try {
      handover = await Handover.create({
        claimId: claim._id,
        itemId: item._id,
        claimantId: claim.claimantId,
        assignedSecurityId: assignedOfficer._id,
        claimantAcknowledgedAt: null,
        scheduledAt: parsed.data.scheduledAt,
        custodyLocation: parsed.data.custodyLocation,
        qrToken,
        otpHash: otpFingerprint(otp),
        otpCiphertext: encryptedOtp.ciphertext,
        otpIv: encryptedOtp.iv,
        otpAuthTag: encryptedOtp.authTag,
        otpExpiresAt: expiresAt,
        status: "scheduled",
        confirmedBy: null,
        confirmedAt: null,
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        throw new HttpError(409, "A handover is already scheduled for this claim.");
      }
      throw error;
    }

    await Claim.updateOne({ _id: claim._id, status: "approved" }, { $set: { status: "handover_scheduled" } });
    await Item.updateOne({ _id: item._id }, { $set: { status: "ready_for_pickup", custodyLocation: parsed.data.custodyLocation } });

    await Notification.create({
      userId: claim.claimantId,
      kind: "handover_scheduled",
      message: `Your supervised handover is scheduled for ${parsed.data.scheduledAt.toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC at ${parsed.data.custodyLocation}. Open My Dashboard for your 6-digit pickup pass.`,
      href: "/dashboard",
    });

    const subs = await TrackSubscription.find({ referenceCode: item.referenceCode, active: true }).lean();
    for (const sub of subs) {
      void sendCampusMail({
        to: sub.email,
        subject: `${item.referenceCode} Ready for Pickup`,
        text: `Item ${item.referenceCode} (${item.title}) is scheduled for supervised pickup at ${parsed.data.custodyLocation}.`,
        category: "status_update",
      });
    }

    await writeAudit(
      { id: staff.id, email: staff.email, role: staff.role },
      "handover.scheduled",
      "handover",
      handover._id.toString(),
      { claimId: claim._id.toString(), itemId: item._id.toString() },
    );

    return Response.json(
      {
        handover: {
          id: handover._id.toString(),
          status: handover.status,
          scheduledAt: handover.scheduledAt.toISOString(),
          custodyLocation: handover.custodyLocation,
          qrToken: handover.qrToken,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ claimId: string }> }) {
  try {
    const user = await requireUser();
    const { claimId } = await params;
    if (!Types.ObjectId.isValid(claimId)) throw new HttpError(404, "Handover not found.");
    await connectDatabase();
    const claim = await Claim.findOne({ _id: claimId, claimantId: user.id, status: "handover_scheduled" });
    if (!claim) throw new HttpError(404, "Handover not found.");
    const handover = await Handover.findOne({ claimId: claim._id, claimantId: user.id, status: "scheduled" })
      .select("+otpCiphertext +otpIv +otpAuthTag +otpExpiresAt qrToken scheduledAt custodyLocation claimantAcknowledgedAt")
      .lean();
    if (!handover || handover.otpExpiresAt <= new Date()) {
      throw new HttpError(410, "This one-time code has expired. Ask campus staff to schedule a new handover.");
    }
    if (!handover.claimantAcknowledgedAt) {
      throw new HttpError(409, "Confirm that you can attend at the scheduled time before viewing your handover code.");
    }
    return Response.json({
      handover: {
        id: handover._id.toString(),
        code: decryptText(handover.otpCiphertext, handover.otpIv, handover.otpAuthTag),
        qrToken: handover.qrToken,
        scheduledAt: handover.scheduledAt.toISOString(),
        custodyLocation: handover.custodyLocation,
        expiresAt: handover.otpExpiresAt.toISOString(),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
