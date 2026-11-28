import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { toPublicItem } from "@/lib/server/items";
import { Item, MatchSuggestion } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("matches:manage");
    await connectDatabase();
    const matches = await MatchSuggestion.find({ state: { $in: ["suggested", "reviewed", "linked"] } })
      .sort({ score: -1, createdAt: -1 })
      .limit(100)
      .lean();
    const itemIds = [...new Set(matches.flatMap((match) => [match.itemId.toString(), match.matchItemId.toString()]))];
    const items = await Item.find({ _id: { $in: itemIds } }).lean();
    const itemMap = new Map(items.map((item) => [item._id.toString(), toPublicItem(item)]));
    return Response.json({
      matches: matches.flatMap((match) => {
        const first = itemMap.get(match.itemId.toString());
        const second = itemMap.get(match.matchItemId.toString());
        return first && second ? [{ id: match._id.toString(), first, second, score: match.score, reasons: match.reasons, state: match.state, createdAt: match.createdAt.toISOString() }] : [];
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}
