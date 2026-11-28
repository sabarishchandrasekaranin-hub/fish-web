import { Types } from "mongoose";
import { connectDatabase } from "@/lib/server/db";
import { scoreItemPair, toPublicItem } from "@/lib/server/items";
import { Item } from "@/lib/server/models";
import { HttpError, jsonError } from "@/lib/server/security";

export async function GET(_request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  try {
    const { itemId } = await params;
    if (!Types.ObjectId.isValid(itemId)) throw new HttpError(404, "Item not found.");
    await connectDatabase();
    const item = await Item.findOne({
      _id: itemId,
      status: { $nin: ["disposed", "archived"] },
    }).lean();
    if (!item) throw new HttpError(404, "Item not found.");

    const candidates = await Item.find({
      _id: { $ne: item._id },
      category: item.category,
      status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "lost", "found"] },
    })
      .sort({ occurredAt: -1 })
      .limit(12)
      .lean();

    const similarItems = candidates
      .map((candidate) => ({ candidate, score: scoreItemPair(item, candidate).score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => toPublicItem(entry.candidate));

    return Response.json({ item: toPublicItem(item), similarItems });
  } catch (error) {
    return jsonError(error);
  }
}
