import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { AuditEntry, Claim, Handover, HelpMessage, Item, RetentionConfig, User } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("overview:read");
    await connectDatabase();

    const now = Date.now();
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now - 13 * 86_400_000);

    const cfg = await RetentionConfig.findOne({ key: "default" }).lean();
    const retentionDays = cfg?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const nearExpiryCutoff = new Date(now - Math.max(retentionDays - 14, 15) * 86_400_000);

    const [
      allItems,
      allClaims,
      completedHandovers,
      openHelp,
      staffUsers,
      recentAudit,
    ] = await Promise.all([
      Item.find({}).sort({ createdAt: -1 }).limit(500).lean(),
      Claim.find({}).sort({ createdAt: -1 }).limit(300).lean(),
      Handover.countDocuments({ status: "completed" }),
      HelpMessage.countDocuments({ status: { $ne: "resolved" } }),
      User.find({ role: { $in: ["staff", "verifier", "manager", "admin"] } }).select("name role").lean(),
      AuditEntry.find({}).sort({ createdAt: -1 }).limit(18).lean(),
    ]);

    const openStatuses = new Set(["reported", "listed", "match_suggested", "claim_submitted", "verifying", "lost", "found"]);
    const totalReported = allItems.length;
    const openFound = allItems.filter((i) => i.kind === "found" && openStatuses.has(i.status)).length;
    const openLost = allItems.filter((i) => i.kind === "lost" && openStatuses.has(i.status)).length;
    const returnedItems = allItems.filter((i) => i.status === "collected" || i.status === "returned");
    const returnedCount = returnedItems.length;
    const returnRate = totalReported > 0 ? Math.round((returnedCount / totalReported) * 100) : 0;

    const durationsHours = returnedItems
      .filter((i) => i.returnedAt)
      .map((i) => Math.max(1, ((i.returnedAt as Date).getTime() - i.createdAt.getTime()) / 3_600_000));
    const avgHoursToReturn = durationsHours.length
      ? Math.round(durationsHours.reduce((a, b) => a + b, 0) / durationsHours.length)
      : 0;

    const pendingClaimsList = allClaims.filter((c) => ["submitted", "under_review", "verification_required"].includes(c.status));
    const claimsOver24h = pendingClaimsList.filter((c) => c.createdAt < dayAgo);
    const unmatchedOver7d = allItems.filter((i) => openStatuses.has(i.status) && i.status !== "match_suggested" && i.occurredAt < weekAgo);
    const nearExpiry = allItems.filter((i) => i.kind === "found" && openStatuses.has(i.status) && i.occurredAt < nearExpiryCutoff);

    // 14-day sparkline buckets
    const sparklines: Array<{ day: string; reported: number; returned: number }> = [];
    for (let offset = 13; offset >= 0; offset -= 1) {
      const d = new Date(now - offset * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      sparklines.push({
        day: key.slice(5),
        reported: allItems.filter((i) => i.createdAt >= fourteenDaysAgo && i.createdAt.toISOString().slice(0, 10) === key).length,
        returned: returnedItems.filter((i) => i.returnedAt && i.returnedAt.toISOString().slice(0, 10) === key).length,
      });
    }

    const catMap = new Map<string, number>();
    const bldMap = new Map<string, number>();
    const workloadMap = new Map<string, number>();
    for (const item of allItems) {
      catMap.set(item.category, (catMap.get(item.category) ?? 0) + 1);
      const bName = item.building || item.location;
      bldMap.set(bName, (bldMap.get(bName) ?? 0) + 1);
      if (item.assignedStaffId) {
        const sid = item.assignedStaffId.toString();
        workloadMap.set(sid, (workloadMap.get(sid) ?? 0) + 1);
      }
    }

    const staffNameMap = new Map(staffUsers.map((u) => [u._id.toString(), `${u.name} (${u.role})`]));

    return Response.json({
      kpis: {
        totalReported,
        openFound,
        openLost,
        returnedCount,
        returnRate,
        avgHoursToReturn,
        pendingClaims: pendingClaimsList.length,
        completedHandovers,
        openHelp,
      },
      sparklines,
      alerts: {
        claimsOver24h: claimsOver24h.slice(0, 8).map((c) => ({
          id: c._id.toString(),
          referenceCode: c.referenceCode,
          ageHours: Math.round((now - c.createdAt.getTime()) / 3_600_000),
          status: c.status,
        })),
        nearExpiry: nearExpiry.slice(0, 8).map((i) => ({
          id: i._id.toString(),
          referenceCode: i.referenceCode,
          title: i.title,
          building: i.building || i.location,
          ageDays: Math.floor((now - i.occurredAt.getTime()) / 86_400_000),
        })),
        unmatchedOver7d: unmatchedOver7d.slice(0, 8).map((i) => ({
          id: i._id.toString(),
          referenceCode: i.referenceCode,
          title: i.title,
          kind: i.kind,
          ageDays: Math.floor((now - i.occurredAt.getTime()) / 86_400_000),
        })),
      },
      charts: {
        byCategory: [...catMap.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
        byBuilding: [...bldMap.entries()].map(([building, count]) => ({ building, count })).sort((a, b) => b.count - a.count),
        staffWorkload: [...workloadMap.entries()].map(([id, count]) => ({
          staffName: staffNameMap.get(id) ?? "Assigned Officer",
          count,
        })),
      },
      activityFeed: recentAudit.map((a) => ({
        id: a._id.toString(),
        actorEmail: a.actorEmail ?? "System",
        actorRole: a.actorRole ?? "system",
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId,
        reason: a.reason,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
