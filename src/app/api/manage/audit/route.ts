import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { AuditEntry } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    await requirePermission("audit:read");
    await connectDatabase();
    const url = new URL(request.url);
    const action = (url.searchParams.get("action") ?? "").trim();
    const targetType = (url.searchParams.get("targetType") ?? "").trim();
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

    const query: Record<string, unknown> = {};
    if (action) query.action = action;
    if (targetType) query.targetType = targetType;

    const entries = await AuditEntry.find(query).sort({ createdAt: -1 }).limit(300).lean();
    const filtered = q
      ? entries.filter(
          (e) =>
            (e.actorEmail ?? "").toLowerCase().includes(q) ||
            e.action.toLowerCase().includes(q) ||
            (e.reason ?? "").toLowerCase().includes(q) ||
            (e.targetId ?? "").toLowerCase().includes(q),
        )
      : entries;

    return Response.json({
      entries: filtered.map((e) => ({
        id: e._id.toString(),
        actorEmail: e.actorEmail ?? "System",
        actorRole: e.actorRole ?? "system",
        action: e.action,
        targetType: e.targetType,
        targetId: e.targetId,
        reason: e.reason,
        metadata: e.metadata ?? {},
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
