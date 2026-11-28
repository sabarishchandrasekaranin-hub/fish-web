import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Claim, Item, User } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    await requirePermission("claims:review");
    await connectDatabase();
    const status = new URL(request.url).searchParams.get("status");
    const query: Record<string, unknown> = { status: { $in: ["submitted", "under_review", "verification_required", "approved", "rejected"] } };
    if (status && ["submitted", "under_review", "verification_required", "approved", "rejected"].includes(status)) query.status = status;
    const claims = await Claim.find(query).select("+verificationScore +reviewerId +reviewNote +reviewedAt")
      .sort({ createdAt: -1 }).limit(80).lean();
    const [items, users] = await Promise.all([
      Item.find({ _id: { $in: claims.map((claim) => claim.itemId) } }).lean(),
      User.find({ _id: { $in: claims.map((claim) => claim.claimantId) } }).select("name email role").lean(),
    ]);
    const itemMap = new Map(items.map((item) => [item._id.toString(), item]));
    const userMap = new Map(users.map((user) => [user._id.toString(), { name: user.name, email: user.email, role: user.role }]));
    return Response.json({
      claims: claims.map((claim) => {
        const item = itemMap.get(claim.itemId.toString());
        return {
          id: claim._id.toString(),
          referenceCode: claim.referenceCode,
          status: claim.status,
          verificationScore: claim.verificationScore,
          reviewNote: claim.reviewNote,
          createdAt: claim.createdAt.toISOString(),
          claimant: userMap.get(claim.claimantId.toString()) ?? null,
          item: item ? { id: item._id.toString(), title: item.title, category: item.category, location: item.location, occurredAt: item.occurredAt.toISOString() } : null,
        };
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}
