import { requireUser } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { toPublicItem } from "@/lib/server/items";
import { Item } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    const user = await requireUser();
    await connectDatabase();
    const items = await Item.find({ createdBy: user.id }).sort({ createdAt: -1 }).limit(100).lean();
    return Response.json({ items: items.map(toPublicItem) });
  } catch (error) {
    return jsonError(error);
  }
}
