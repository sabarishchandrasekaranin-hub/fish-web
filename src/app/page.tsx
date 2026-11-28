import { connectDatabase } from "@/lib/server/db";
import { toPublicItem } from "@/lib/server/items";
import { Handover, Item } from "@/lib/server/models";
import type { PublicItem, PublicStats } from "@/lib/campus/types";
import CampusHome from "@/components/sites/campus-lost-found/CampusHome";

export const dynamic = "force-dynamic";

async function loadInitialHomeData(): Promise<{ initialItems: PublicItem[]; initialStats: PublicStats | null }> {
  try {
    await connectDatabase();
    const [recentDocs, reported, returned, openFound, handovers] = await Promise.all([
      Item.find({
        status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "lost", "found"] },
        approvedClaimId: null,
      })
        .sort({ occurredAt: -1, createdAt: -1 })
        .limit(3)
        .lean(),
      Item.countDocuments({}),
      Item.countDocuments({ status: { $in: ["collected", "returned"] } }),
      Item.countDocuments({
        kind: "found",
        status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "found"] },
        approvedClaimId: null,
      }),
      Handover.countDocuments({ status: "completed" }),
    ]);

    return {
      initialItems: recentDocs.map(toPublicItem),
      initialStats: { reported, returned, openFound, handovers },
    };
  } catch {
    return { initialItems: [], initialStats: null };
  }
}

export default async function Home() {
  const { initialItems, initialStats } = await loadInitialHomeData();
  return <CampusHome initialItems={initialItems} initialStats={initialStats} />;
}
