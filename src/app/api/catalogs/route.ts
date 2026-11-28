import { connectDatabase } from "@/lib/server/db";
import { CampusLocation, Category } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await connectDatabase();
    const [categories, locations] = await Promise.all([
      Category.find({ active: true }).select("name").sort({ name: 1 }).lean(),
      CampusLocation.find({ active: true }).select("name").sort({ name: 1 }).lean(),
    ]);
    return Response.json({ categories: categories.map((entry) => entry.name), locations: locations.map((entry) => entry.name) });
  } catch (error) {
    return jsonError(error);
  }
}
