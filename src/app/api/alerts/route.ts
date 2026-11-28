import { Types } from "mongoose";
import { savedAlertSchema } from "@/lib/campus/validation";
import { requireUser } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { SavedAlert } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET() {
  try {
    const user = await requireUser();
    await connectDatabase();
    const alerts = await SavedAlert.find({ userId: user.id }).sort({ createdAt: -1 }).limit(30).lean();
    return Response.json({
      alerts: alerts.map((a) => ({
        id: a._id.toString(),
        query: a.query,
        kind: a.kind,
        category: a.category,
        building: a.building,
        active: a.active,
        lastTriggeredAt: a.lastTriggeredAt ? a.lastTriggeredAt.toISOString() : null,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    const parsed = savedAlertSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Invalid saved alert parameters.");
    await connectDatabase();
    const count = await SavedAlert.countDocuments({ userId: user.id, active: true });
    if (count >= 15) throw new HttpError(409, "Maximum of 15 active saved alerts reached.");

    const alert = await SavedAlert.create({
      userId: new Types.ObjectId(user.id),
      email: user.email,
      query: parsed.data.query,
      kind: parsed.data.kind,
      category: parsed.data.category,
      building: parsed.data.building,
      active: true,
    });
    await writeAudit({ id: user.id, email: user.email, role: user.role }, "alert.created", "saved_alert", alert._id.toString());
    return Response.json(
      {
        alert: {
          id: alert._id.toString(),
          query: alert.query,
          kind: alert.kind,
          category: alert.category,
          building: alert.building,
          active: alert.active,
          createdAt: alert.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    if (!Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid alert ID.");
    await connectDatabase();
    await SavedAlert.deleteOne({ _id: id, userId: user.id });
    return Response.json({ deleted: true });
  } catch (error) {
    return jsonError(error);
  }
}
