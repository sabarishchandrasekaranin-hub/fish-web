import { z } from "zod";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { CampusLocation, Category } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

const catalogSchema = z.object({ type: z.enum(["category", "location"]), name: z.string().trim().min(2).max(100) });

export async function GET() {
  try {
    await requirePermission("overview:read");
    await connectDatabase();
    const [categories, locations] = await Promise.all([Category.find().sort({ name: 1 }).lean(), CampusLocation.find().sort({ name: 1 }).lean()]);
    return Response.json({
      categories: categories.map((entry) => ({ id: entry._id.toString(), name: entry.name, active: entry.active })),
      locations: locations.map((entry) => ({ id: entry._id.toString(), name: entry.name, active: entry.active })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("retention:manage");
    const parsed = catalogSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Enter a valid category or campus location.");
    await connectDatabase();
    const collection = parsed.data.type === "category" ? Category : CampusLocation;
    const duplicate = await collection.exists({ name: { $regex: `^${parsed.data.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
    if (duplicate) throw new HttpError(409, "That value already exists.");
    const value = await collection.create({ name: parsed.data.name, active: true });
    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, `${parsed.data.type}.created`, parsed.data.type, value._id.toString());
    return Response.json({ entry: { id: value._id.toString(), name: value.name, active: value.active } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
