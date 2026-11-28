import { Types } from "mongoose";
import { requireUser } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Notification } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    const user = await requireUser();
    await connectDatabase();
    const notifications = await Notification.find({ userId: user.id }).sort({ createdAt: -1 }).limit(40).lean();
    return Response.json({ notifications: notifications.map((notification) => ({
      id: notification._id.toString(),
      kind: notification.kind,
      message: notification.message,
      href: notification.href,
      readAt: notification.readAt?.toISOString() ?? null,
      createdAt: notification.createdAt.toISOString(),
    })) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || !("id" in body) || typeof body.id !== "string" || !Types.ObjectId.isValid(body.id)) {
      throw new HttpError(400, "Notification id is invalid.");
    }
    await connectDatabase();
    await Notification.updateOne({ _id: body.id, userId: user.id }, { $set: { readAt: new Date() } });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
