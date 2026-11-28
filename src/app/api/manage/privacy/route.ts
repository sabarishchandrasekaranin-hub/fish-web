import { Types } from "mongoose";
import { retentionSchema } from "@/lib/campus/validation";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { sendCampusMail } from "@/lib/server/mailer";
import { ConsentRecord, DeletionRequest, Item, Notification, RetentionConfig, Session, User } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("audit:read");
    await connectDatabase();
    const [config, consents, deletions, openFound] = await Promise.all([
      RetentionConfig.findOne({ key: "default" }).lean(),
      ConsentRecord.find({}).sort({ createdAt: -1 }).limit(80).lean(),
      DeletionRequest.find({}).sort({ createdAt: -1 }).limit(60).lean(),
      Item.countDocuments({ kind: "found", status: { $in: ["reported", "listed", "match_suggested"] } }),
    ]);
    const days = config?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const expiredCandidates = await Item.countDocuments({
      kind: "found",
      status: { $in: ["reported", "listed", "match_suggested"] },
      occurredAt: { $lt: new Date(Date.now() - days * 86_400_000) },
      approvedClaimId: null,
    });

    return Response.json({
      settings: {
        days,
        sessionTimeoutMinutes: config?.sessionTimeoutMinutes ?? 480,
        weeklySummaryEnabled: config?.weeklySummaryEnabled ?? true,
        weeklySummaryLastSentAt: config?.weeklySummaryLastSentAt?.toISOString() ?? null,
      },
      expiredCandidates,
      openFound,
      consents: consents.map((c) => ({
        id: c._id.toString(),
        email: c.email,
        noticeVersion: c.noticeVersion,
        purposes: c.purposes,
        isMinor: c.isMinor,
        guardianEmail: c.guardianEmail,
        acceptedAt: c.acceptedAt.toISOString(),
        withdrawnAt: c.withdrawnAt?.toISOString() ?? null,
      })),
      deletions: deletions.map((d) => ({
        id: d._id.toString(),
        userId: d.userId.toString(),
        email: d.email,
        reason: d.reason,
        scope: d.scope,
        status: d.status,
        createdAt: d.createdAt.toISOString(),
        completedAt: d.completedAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action ?? "");
    await connectDatabase();

    if (action === "update_settings") {
      const admin = await requirePermission("retention:manage");
      const parsed = retentionSchema.safeParse(body);
      if (!parsed.success) throw new HttpError(400, "Retention must be 30-3650 days and session timeout 15-10080 minutes.");
      const cfg = await RetentionConfig.findOneAndUpdate(
        { key: "default" },
        {
          $set: {
            days: parsed.data.days,
            ...(parsed.data.sessionTimeoutMinutes ? { sessionTimeoutMinutes: parsed.data.sessionTimeoutMinutes } : {}),
            ...(typeof parsed.data.weeklySummaryEnabled === "boolean" ? { weeklySummaryEnabled: parsed.data.weeklySummaryEnabled } : {}),
            updatedBy: new Types.ObjectId(admin.id),
          },
          $setOnInsert: { key: "default" },
        },
        { upsert: true, new: true },
      );
      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "privacy.settings_updated", "retention_config", "default", {
        days: cfg.days,
        sessionTimeoutMinutes: cfg.sessionTimeoutMinutes,
      });
      return Response.json({ ok: true, days: cfg.days, sessionTimeoutMinutes: cfg.sessionTimeoutMinutes });
    }

    if (action === "run_auto_expiry") {
      const admin = await requirePermission("retention:manage");
      const cfg = await RetentionConfig.findOne({ key: "default" }).lean();
      const days = cfg?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
      const cutoff = new Date(Date.now() - days * 86_400_000);
      const result = await Item.updateMany(
        { kind: "found", status: { $in: ["reported", "listed", "match_suggested"] }, occurredAt: { $lt: cutoff }, approvedClaimId: null },
        { $set: { status: "expired" } },
      );
      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "privacy.auto_expiry_run", "item", null, {
        expiredCount: result.modifiedCount,
        retentionDays: days,
      });
      return Response.json({ ok: true, expiredCount: result.modifiedCount });
    }

    if (action === "process_deletion") {
      const admin = await requirePermission("privacy:manage");
      const requestId = String(body.requestId ?? "");
      const decision = String(body.decision ?? "");
      if (!Types.ObjectId.isValid(requestId) || !["approve", "complete", "reject"].includes(decision)) {
        throw new HttpError(400, "Invalid deletion request or decision.");
      }
      const reqDoc = await DeletionRequest.findById(requestId);
      if (!reqDoc) throw new HttpError(404, "Deletion request not found.");

      reqDoc.reviewedBy = new Types.ObjectId(admin.id);
      reqDoc.reviewedAt = new Date();

      if (decision === "complete") {
        const anonSlug = `anonymized-${reqDoc.userId.toString().slice(-6)}@removed.campus.invalid`;
        await User.updateOne(
          { _id: reqDoc.userId },
          { $set: { name: "Anonymized Campus Member", email: anonSlug, department: null, phone: null, disabledAt: new Date() } },
        );
        await Session.deleteMany({ userId: reqDoc.userId });
        reqDoc.status = "completed";
        reqDoc.completedAt = new Date();
      } else {
        reqDoc.status = decision === "approve" ? "approved" : "rejected";
      }
      await reqDoc.save();

      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, `deletion.${reqDoc.status}`, "deletion_request", requestId, {
        userId: reqDoc.userId.toString(),
      });
      return Response.json({ ok: true, status: reqDoc.status });
    }

    if (action === "send_weekly_summary") {
      const actor = await requirePermission("reports:weekly");
      const weekAgo = new Date(Date.now() - 7 * 86_400_000);
      const [config, newReports, returnedCount, managers] = await Promise.all([
        RetentionConfig.findOne({ key: "default" }).lean(),
        Item.countDocuments({ createdAt: { $gte: weekAgo } }),
        Item.countDocuments({ status: { $in: ["collected", "returned"] }, returnedAt: { $gte: weekAgo } }),
        User.find({ role: { $in: ["manager", "admin", "campus_admin", "system_admin"] }, disabledAt: null }).select("email").lean(),
      ]);
      if (config?.weeklySummaryEnabled === false) throw new HttpError(409, "Weekly summaries are disabled in the retention policy.");
      if (!managers.length) throw new HttpError(409, "No active managers or administrators can receive the summary.");
      const message = `${newReports} new reports and ${returnedCount} belongings returned over the past seven days.`;
      await Notification.insertMany(managers.map((manager) => ({
        userId: manager._id,
        kind: "weekly_summary",
        message,
        href: "/manage",
      })));
      const receipt = await sendCampusMail({
        to: managers.map((manager) => manager.email),
        subject: "Campus Lost & Found weekly summary",
        text: message,
        category: "weekly_summary",
      });
      await RetentionConfig.updateOne({ key: "default" }, { $set: { weeklySummaryLastSentAt: new Date() } }, { upsert: true });
      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "report.weekly_summary_published", "retention_config", "default", {
        newReports,
        returnedCount,
        recipients: managers.length,
        emailAccepted: receipt.deliveredVia === "webhook",
      });
      return Response.json({ ok: true, receipt, summary: { newReports, returnedCount, recipients: managers.length } });
    }

    throw new HttpError(400, "Unsupported privacy action.");
  } catch (error) {
    return jsonError(error);
  }
}
