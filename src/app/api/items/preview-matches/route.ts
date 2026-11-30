import { normalizeCategoryName } from "@/lib/campus/categories";
import { connectDatabase } from "@/lib/server/db";
import { scoreItemPair, toPublicItem } from "@/lib/server/items";
import { Item } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    await connectDatabase();
    const url = new URL(request.url);
    const title = (url.searchParams.get("title") ?? "").trim().slice(0, 100);
    const rawCategory = (url.searchParams.get("category") ?? "").trim().slice(0, 60);
    const category = rawCategory ? normalizeCategoryName(rawCategory) : "";
    const building = (url.searchParams.get("building") ?? "").trim().slice(0, 100);
    const description = (url.searchParams.get("description") ?? "").trim().slice(0, 300);
    const kind = url.searchParams.get("kind") === "found" ? "lost" : "found";

    if (title.length < 2 && !category) {
      return Response.json({ matches: [] });
    }

    const candidates = await Item.find({
      kind,
      status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "found", "lost"] },
      approvedClaimId: null,
      ...(category ? { category: rawCategory && rawCategory !== category ? { $in: [rawCategory, category] } : category } : {}),
    })
      .sort({ occurredAt: -1 })
      .limit(35)
      .lean();

    const pseudoItem = {
      title,
      description: `${title} ${description}`.trim(),
      category: category || "Accessories and Other",
      location: building || "Main Library",
      building: building || "Main Library",
      occurredAt: new Date(),
      approximateTime: null,
      brand: null,
      color: null,
    };

    const scored = candidates
      .map((c) => {
        const res = scoreItemPair(pseudoItem, c);
        return { item: toPublicItem(c), score: res.score, reasons: res.reasons };
      })
      .filter((entry) => entry.score >= 22)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    return Response.json({ matches: scored });
  } catch (error) {
    return jsonError(error);
  }
}
