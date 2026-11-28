import { CAMPUS_BUILDINGS, isDeskOpenNow } from "@/lib/campus/buildings";
import { connectDatabase } from "@/lib/server/db";
import { toPublicItem } from "@/lib/server/items";
import { Item } from "@/lib/server/models";
import { buildPublicItemQuery } from "@/lib/server/public-item-query";
import { jsonError } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    await connectDatabase();
    const filters = new URL(request.url).searchParams;
    const sortDirection = filters.get("sort") === "oldest" ? 1 : -1;
    const items = await Item.find(buildPublicItemQuery(filters))
      .sort({ occurredAt: sortDirection })
      .limit(200)
      .lean();

    const publicItems = items.map(toPublicItem);
    const buildings = CAMPUS_BUILDINGS.map((b) => {
      const buildingItems = publicItems.filter(
        (i) => i.building.toLowerCase() === b.name.toLowerCase() || i.location.toLowerCase() === b.name.toLowerCase(),
      );
      return {
        ...b,
        openNow: isDeskOpenNow(b),
        lostCount: buildingItems.filter((i) => i.kind === "lost").length,
        foundCount: buildingItems.filter((i) => i.kind === "found").length,
        totalCount: buildingItems.length,
        items: buildingItems.slice(0, 8),
      };
    });

    return Response.json({ buildings, totalItems: publicItems.length });
  } catch (error) {
    return jsonError(error);
  }
}
