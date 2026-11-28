import { hasPermission } from "@/lib/campus/permissions";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Claim, CustodyRecordModel, DisposalRecordModel, Handover, Item, MatchSuggestion, RetentionConfig, User } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    const actor = await requirePermission("overview:read");
    await connectDatabase();

    const cfg = await RetentionConfig.findOne({ key: "default" }).lean();
    const retentionDays = cfg?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
    const canReviewProof = hasPermission(actor.role, "private:unmask");

    const [claims, matches, handovers, items, ageingItems, disposals, custody, staffUsers] = await Promise.all([
      Claim.find({}).select(canReviewProof ? "+verificationScore +reviewNote" : "-verificationScore -reviewNote").sort({ createdAt: -1 }).limit(80).lean(),
      MatchSuggestion.find({}).sort({ score: -1, createdAt: -1 }).limit(80).lean(),
      Handover.find({}).sort({ scheduledAt: 1 }).limit(80).lean(),
      Item.find({ status: { $nin: ["disposed", "archived"] } }).sort({ createdAt: -1 }).limit(120).lean(),
      Item.find({ kind: "found", status: { $in: ["reported", "listed", "match_suggested", "expired", "found"] }, occurredAt: { $lt: cutoff }, approvedClaimId: null }).sort({ occurredAt: 1 }).limit(60).lean(),
      DisposalRecordModel.find({}).sort({ createdAt: -1 }).limit(60).lean(),
      CustodyRecordModel.find({}).sort({ createdAt: -1 }).limit(60).lean(),
      User.find({ role: { $in: ["staff", "verifier", "admin"] }, disabledAt: null }).select("name email role").lean(),
    ]);

    const allUsers = await User.find({}).select("name email role").lean();
    const userMap = new Map(allUsers.map((u) => [u._id.toString(), u]));
    const itemMap = new Map(items.map((i) => [i._id.toString(), i]));

    return Response.json({
      claims: claims.map((c) => {
        const it = itemMap.get(c.itemId.toString());
        const u = userMap.get(c.claimantId.toString());
        return {
          id: c._id.toString(),
          referenceCode: c.referenceCode,
          status: c.status,
          verificationScore: canReviewProof ? c.verificationScore : null,
          reviewNote: canReviewProof ? c.reviewNote ?? null : null,
          createdAt: c.createdAt.toISOString(),
          itemId: c.itemId.toString(),
          itemTitle: it?.title ?? "Campus Item",
          itemRef: it?.referenceCode ?? "",
          itemBuilding: it?.building ?? it?.location ?? "",
          claimantName: u?.name ?? "Campus User",
          claimantEmail: u?.email ?? "",
        };
      }),
      matches: matches.map((m) => {
        const first = itemMap.get(m.itemId.toString());
        const second = itemMap.get(m.matchItemId.toString());
        return {
          id: m._id.toString(),
          score: m.score,
          reasons: m.reasons,
          state: m.state,
          first: first ? { id: first._id.toString(), referenceCode: first.referenceCode, title: first.title, kind: first.kind, building: first.building, description: first.description } : null,
          second: second ? { id: second._id.toString(), referenceCode: second.referenceCode, title: second.title, kind: second.kind, building: second.building, description: second.description } : null,
        };
      }),
      handovers: handovers.map((h) => {
        const it = itemMap.get(h.itemId.toString());
        const u = userMap.get(h.claimantId.toString());
        const off = userMap.get(h.assignedSecurityId.toString());
        return {
          id: h._id.toString(),
          status: h.status,
          scheduledAt: h.scheduledAt.toISOString(),
          custodyLocation: h.custodyLocation,
          acknowledged: Boolean(h.claimantAcknowledgedAt),
          itemTitle: it?.title ?? "Campus Item",
          itemRef: it?.referenceCode ?? "",
          claimantName: u?.name ?? "Claimant",
          assignedOfficer: off?.name ?? "Staff",
        };
      }),
      inventory: items.map((i) => ({
        id: i._id.toString(),
        referenceCode: i.referenceCode,
        title: i.title,
        kind: i.kind,
        category: i.category,
        status: i.status,
        building: i.building || i.location,
        shelfCode: i.shelfCode ?? "",
        custodyLocation: i.custodyLocation ?? "",
        occurredAt: i.occurredAt.toISOString(),
      })),
      ageing: ageingItems.map((i) => ({
        id: i._id.toString(),
        referenceCode: i.referenceCode,
        title: i.title,
        category: i.category,
        building: i.building || i.location,
        ageDays: Math.floor((Date.now() - i.occurredAt.getTime()) / 86_400_000),
      })),
      disposals: disposals.map((d) => {
        const it = itemMap.get(d.itemId.toString());
        return {
          id: d._id.toString(),
          itemId: d.itemId.toString(),
          itemTitle: it?.title ?? "Archived Item",
          reason: d.reason,
          status: d.status,
          approvalCount: d.approvals.length,
          createdAt: d.createdAt.toISOString(),
        };
      }),
      custody: custody.map((c) => {
        const it = itemMap.get(c.itemId.toString());
        const act = userMap.get(c.actorId.toString());
        return {
          id: c._id.toString(),
          itemTitle: it?.title ?? "Campus Item",
          action: c.action,
          location: c.location,
          actorName: act?.name ?? "Staff",
          note: c.note,
          createdAt: c.createdAt.toISOString(),
        };
      }),
      officers: staffUsers.map((s) => ({
        id: s._id.toString(),
        name: s.name,
        email: s.email,
        role: s.role,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
