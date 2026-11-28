import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("people:read");
    await connectDatabase();
    const users = await User.find().select("name email role disabledAt createdAt").sort({ createdAt: -1 }).limit(200).lean();
    return Response.json({
      users: users.map((user) => ({
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        disabled: Boolean(user.disabledAt),
        createdAt: user.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
