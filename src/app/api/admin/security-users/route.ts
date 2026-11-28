import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("claims:review");
    await connectDatabase();
    const users = await User.find({ role: { $in: ["staff", "verifier", "admin", "security"] }, disabledAt: null })
      .select("name email role")
      .sort({ name: 1 })
      .limit(100)
      .lean();
    return Response.json({ users: users.map((user) => ({ id: user._id.toString(), name: user.name, email: user.email, role: user.role })) });
  } catch (error) {
    return jsonError(error);
  }
}
