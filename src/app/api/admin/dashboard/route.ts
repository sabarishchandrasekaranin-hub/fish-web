import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Claim, Handover, Item, RetentionConfig } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("overview:read");
    await connectDatabase();
    const retention = await RetentionConfig.findOne({ key: "default" }).lean();
    const retentionDays = retention?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const agedBefore = new Date(Date.now() - retentionDays * 86_400_000);
    const [totalReported, lostItems, foundItems, pendingClaims, approvedClaims, successfulHandovers, unclaimedItems, verificationFailures] = await Promise.all([
      Item.countDocuments({}),
      Item.countDocuments({ kind: "lost", status: { $nin: ["collected", "disposed"] } }),
      Item.countDocuments({ kind: "found", status: { $nin: ["collected", "disposed"] } }),
      Claim.countDocuments({ status: { $in: ["submitted", "under_review", "verification_required"] } }),
      Claim.countDocuments({ status: { $in: ["approved", "handover_scheduled", "completed"] } }),
      Handover.countDocuments({ status: "completed" }),
      Item.countDocuments({ kind: "found", status: { $in: ["reported", "listed", "match_suggested"] }, occurredAt: { $lt: agedBefore }, approvedClaimId: null }),
      Claim.countDocuments({ status: "rejected", verificationScore: { $lte: 25 } }),
    ]);
    return Response.json({
      metrics: { totalReported, lostItems, foundItems, pendingClaims, approvedClaims, successfulHandovers, unclaimedItems, verificationFailures },
      retentionDays,
      agedBefore: agedBefore.toISOString(),
    });
  } catch (error) {
    return jsonError(error);
  }
}
