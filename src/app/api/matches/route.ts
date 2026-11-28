import { requireUser } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { getMatchViewsForItemIds } from "@/lib/server/items";
import { Item } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    const user = await requireUser();
    await connectDatabase();
    const items = await Item.find({ createdBy: user.id }).select("_id").lean();
    return Response.json({ matches: await getMatchViewsForItemIds(items.map((item) => item._id)) });
  } catch (error) {
    return jsonError(error);
  }
}
