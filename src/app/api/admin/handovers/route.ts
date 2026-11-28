import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Handover, Item, User } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    const user = await requirePermission("overview:read");
    await connectDatabase();
    const query = user.role === "staff"
      ? { status: "scheduled" as const, assignedSecurityId: user.id }
      : { status: "scheduled" as const };
    const handovers = await Handover.find(query).sort({ scheduledAt: 1 }).limit(100).lean();
    const [items, claimants, officers] = await Promise.all([
      Item.find({ _id: { $in: handovers.map((handover) => handover.itemId) } }).select("title category").lean(),
      User.find({ _id: { $in: handovers.map((handover) => handover.claimantId) } }).select("name email").lean(),
      User.find({ _id: { $in: handovers.map((handover) => handover.assignedSecurityId) } }).select("name").lean(),
    ]);
    const itemMap = new Map(items.map((item) => [item._id.toString(), { title: item.title, category: item.category }]));
    const claimantMap = new Map(claimants.map((claimant) => [claimant._id.toString(), { name: claimant.name, email: claimant.email }]));
    const officerMap = new Map(officers.map((officer) => [officer._id.toString(), { name: officer.name }]));
    return Response.json({
      handovers: handovers.map((handover) => ({
        id: handover._id.toString(),
        scheduledAt: handover.scheduledAt.toISOString(),
        custodyLocation: handover.custodyLocation,
        claimantAcknowledged: handover.claimantAcknowledgedAt !== null,
        assignedSecurity: officerMap.get(handover.assignedSecurityId.toString()) ?? null,
        item: itemMap.get(handover.itemId.toString()) ?? null,
        claimant: claimantMap.get(handover.claimantId.toString()) ?? null,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
