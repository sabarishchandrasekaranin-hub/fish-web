import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { AuditEntry } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await requirePermission("audit:read");
    await connectDatabase();
    const entries = await AuditEntry.find().sort({ createdAt: -1 }).limit(200).populate("actorId", "name email").lean();
    return Response.json({
      entries: entries.map((entry) => ({
        id: entry._id.toString(),
        actor: typeof entry.actorId === "object" && entry.actorId !== null && "name" in entry.actorId ? { name: String(entry.actorId.name) } : null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        reason: entry.reason ?? null,
        metadata: entry.metadata,
        createdAt: entry.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
