import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Claim, DisposalRecordModel, Item, RetentionConfig } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("overview:read");
    await connectDatabase();
    const retention = await RetentionConfig.findOne({ key: "default" }).lean();
    const retentionDays = retention?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const agedBefore = new Date(Date.now() - retentionDays * 86_400_000);
    const [reported, returned, categoryDistribution, locationHotspots, unclaimedVolume, disposalVolume, verificationFailures, returnedItems] = await Promise.all([
      Item.countDocuments({}),
      Item.countDocuments({ status: { $in: ["collected", "returned"] } }),
      Item.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]),
      Item.aggregate<{ _id: string; count: number }>([{ $match: { status: { $in: ["reported", "listed", "match_suggested", "lost", "found"] } } }, { $group: { _id: "$location", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]),
      Item.countDocuments({ kind: "found", status: { $in: ["reported", "listed", "match_suggested", "found"] }, occurredAt: { $lt: agedBefore }, approvedClaimId: null }),
      DisposalRecordModel.countDocuments({ status: { $in: ["approved", "completed"] } }),
      Claim.countDocuments({ status: "rejected", verificationScore: { $lte: 25 } }),
      Item.find({ status: { $in: ["collected", "returned"] }, returnedAt: { $ne: null } }).select("occurredAt returnedAt").sort({ returnedAt: -1 }).limit(1500).lean(),
    ]);
    const returnDurations = returnedItems
      .map((item) => (item.returnedAt ? Math.max(0, item.returnedAt.getTime() - item.occurredAt.getTime()) / 86_400_000 : null))
      .filter((days): days is number => days !== null)
      .sort((a, b) => a - b);
    const middle = Math.floor(returnDurations.length / 2);
    const medianDaysToReturn = returnDurations.length
      ? returnDurations.length % 2
        ? returnDurations[middle]
        : (returnDurations[middle - 1] + returnDurations[middle]) / 2
      : null;
    return Response.json({
      metrics: {
        reported,
        returned,
        returnRate: reported ? Math.round((returned / reported) * 100) : 0,
        medianDaysToReturn: medianDaysToReturn === null ? null : Math.round(medianDaysToReturn * 10) / 10,
        unclaimedVolume,
        disposalVolume,
        verificationFailures,
        retentionDays,
      },
      categoryDistribution: categoryDistribution.map(({ _id, count }) => ({ category: _id, count })),
      locationHotspots: locationHotspots.map(({ _id, count }) => ({ location: _id, count })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
