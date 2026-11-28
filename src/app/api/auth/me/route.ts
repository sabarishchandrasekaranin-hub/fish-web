import { z } from "zod";
import { getCurrentUser, requireUser, safeUser } from "@/lib/server/auth";
import { User } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

const profileSchema = z.strictObject({
  name: z.string().trim().min(2).max(80),
  department: z.string().trim().max(80),
});

export async function GET() {
  try {
    return Response.json({ user: await getCurrentUser() });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await enforceSameOrigin(request);
    const actor = await requireUser();
    const parsed = profileSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Enter a name and an optional department of up to 80 characters.");

    const user = await User.findOneAndUpdate(
      { _id: actor.id, disabledAt: null },
      { $set: { name: parsed.data.name, department: parsed.data.department || null } },
      { new: true },
    );
    if (!user) throw new HttpError(401, "Sign in to continue.");

    await writeAudit(actor, "account.profile_updated", "user", actor.id);
    return Response.json({ user: safeUser(user) });
  } catch (error) {
    return jsonError(error);
  }
}
