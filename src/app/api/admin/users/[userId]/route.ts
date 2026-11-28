import { z } from "zod";
import { Types } from "mongoose";
import { userRoles } from "@/lib/campus/types";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Session, User } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

const updateSchema = z.object({ role: z.enum(userRoles).optional(), disabled: z.boolean().optional() }).refine((value) => value.role !== undefined || value.disabled !== undefined);

export async function PATCH(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("people:manage");
    const { userId } = await params;
    if (!Types.ObjectId.isValid(userId)) throw new HttpError(404, "User not found.");
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Choose a supported role or account state.");
    if (userId === admin.id && parsed.data.disabled) throw new HttpError(409, "You cannot disable your own account.");
    await connectDatabase();
    const update: { role?: string; disabledAt?: Date | null } = {};
    if (parsed.data.role) update.role = parsed.data.role;
    if (parsed.data.disabled !== undefined) update.disabledAt = parsed.data.disabled ? new Date() : null;
    const user = await User.findByIdAndUpdate(userId, { $set: update }, { new: true }).select("name email role disabledAt");
    if (!user) throw new HttpError(404, "User not found.");
    if (user.disabledAt) await Session.deleteMany({ userId: user._id });
    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "user.access_updated", "user", userId, { role: user.role, disabled: Boolean(user.disabledAt) });
    return Response.json({ user: { id: user._id.toString(), name: user.name, email: user.email, role: user.role, disabled: Boolean(user.disabledAt) } });
  } catch (error) {
    return jsonError(error);
  }
}
