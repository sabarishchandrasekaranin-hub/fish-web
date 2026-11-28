import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Item } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    await requirePermission("items:operate");
    await connectDatabase();
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const query: Record<string, unknown> = status ? { status } : {};
    const items = await Item.find(query).sort({ createdAt: -1 }).limit(200).lean();
    return Response.json({
      items: items.map((item) => ({
        id: item._id.toString(),
        referenceCode: item.referenceCode,
        title: item.title,
        category: item.category,
        kind: item.kind,
        status: item.status,
        location: item.location,
        custodyLocation: item.custodyLocation,
        occurredAt: item.occurredAt.toISOString(),
        createdAt: item.createdAt.toISOString(),
        imageUrl: item.imageId ? `/api/images/${encodeURIComponent(item.imageId)}` : null,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
