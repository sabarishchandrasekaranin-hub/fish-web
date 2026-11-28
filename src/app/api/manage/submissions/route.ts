import { Types } from "mongoose";
import { canUpdateInboxItemStatus } from "@/lib/campus/workflow";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { Claim, HelpMessage, Item, RetentionConfig, User } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";
import { loadUnifiedSubmissions } from "@/lib/server/submissions";

const PAGE_SIZE = 50;

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("submissions:read");
    await connectDatabase();
    const url = new URL(request.url);
    const type = url.searchParams.get("type") ?? "";
    const status = url.searchParams.get("status") ?? "";
    const q = (url.searchParams.get("q") ?? "").trim();
    const requestedPage = Number(url.searchParams.get("page") ?? 1);

    const submissions = await loadUnifiedSubmissions(actor.role, type, status, q);
    const pageCount = Math.max(1, Math.ceil(submissions.length / PAGE_SIZE));
    const page = Number.isSafeInteger(requestedPage) ? Math.min(Math.max(1, requestedPage), pageCount) : 1;
    const offset = (page - 1) * PAGE_SIZE;
    const staffRoster = await User.find({ role: { $in: ["staff", "verifier", "manager", "admin"] }, disabledAt: null })
      .select("name email role")
      .lean();

    await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "submissions.viewed", "inbox", null, {
      filterType: type || "all",
      count: submissions.length,
    });

    return Response.json({
      submissions: submissions.slice(offset, offset + PAGE_SIZE),
      page,
      pageCount,
      staffRoster: staffRoster.map((s) => ({ id: s._id.toString(), name: s.name, role: s.role })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await enforceSameOrigin(request);
    const actor = await requirePermission("submissions:read");
    await connectDatabase();
    const body = (await request.json()) as Record<string, unknown>;

    // Bulk action handling
    if (Array.isArray(body.uids) && typeof body.bulkAction === "string") {
      const action = body.bulkAction;
      if (action === "assign_self") await requirePermission("submissions:assign");
      else if (action === "mark_expired" || action === "resolve_help") await requirePermission("items:operate");
      else throw new HttpError(400, "Unsupported bulk action.");
      const uids = [...new Set(body.uids.filter((uid): uid is string => typeof uid === "string"))].slice(0, PAGE_SIZE);
      const retention = action === "mark_expired" ? await RetentionConfig.findOne({ key: "default" }).lean() : null;
      const cutoff = new Date(Date.now() - (retention?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180)) * 86_400_000);
      let updated = 0;
      for (const uid of uids) {
        const [prefix, id] = uid.split(":");
        if (!Types.ObjectId.isValid(id)) continue;
        if (prefix === "item" && action === "assign_self") {
          const result = await Item.updateOne({ _id: id, assignedStaffId: { $ne: actor.id } }, { $set: { assignedStaffId: new Types.ObjectId(actor.id) } });
          updated += result.modifiedCount;
        } else if (prefix === "item" && action === "mark_expired") {
          const result = await Item.updateOne(
            { _id: id, kind: "found", status: { $in: ["listed", "match_suggested"] }, approvedClaimId: null, occurredAt: { $lt: cutoff } },
            { $set: { status: "expired" } },
          );
          updated += result.modifiedCount;
        } else if (prefix === "help" && action === "resolve_help") {
          const result = await HelpMessage.updateOne({ _id: id, status: { $ne: "resolved" } }, { $set: { status: "resolved", assignedTo: new Types.ObjectId(actor.id) } });
          updated += result.modifiedCount;
        }
      }
      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "submissions.bulk_action", "inbox", null, {
        bulkAction: body.bulkAction,
        updated,
      });
      return Response.json({ updated });
    }

    const uid = String(body.uid ?? "");
    const [prefix, id] = uid.split(":");
    if (!Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid submission identifier.");

    if (prefix === "item") {
      const item = await Item.findById(id);
      if (!item) throw new HttpError(404, "Item not found.");

      if (typeof body.shelfCode === "string" || typeof body.assigneeId === "string" || typeof body.status === "string") {
        await requirePermission("items:operate");
        if (typeof body.shelfCode === "string") item.shelfCode = body.shelfCode.trim().slice(0, 40) || null;
        if (typeof body.assigneeId === "string") {
          if (body.assigneeId && (!Types.ObjectId.isValid(body.assigneeId) || !await User.exists({
            _id: body.assigneeId, role: { $in: ["staff", "verifier", "manager", "admin"] }, disabledAt: null,
          }))) throw new HttpError(400, "Choose an active campus officer.");
          item.assignedStaffId = body.assigneeId ? new Types.ObjectId(body.assigneeId) : null;
        }
        if (typeof body.status === "string" && body.status !== item.status) {
          if (!canUpdateInboxItemStatus(item.status, body.status)) {
            throw new HttpError(409, "This status change requires its dedicated claim, handover, or retention workflow.");
          }
          if (body.status === "expired") {
            const retention = await RetentionConfig.findOne({ key: "default" }).lean();
            const days = retention?.days ?? Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
            if (item.kind !== "found" || item.approvedClaimId || item.occurredAt.getTime() >= Date.now() - days * 86_400_000) {
              throw new HttpError(409, "This item has not reached its configured retention period or has an approved claim.");
            }
          }
          item.status = body.status;
        }
      }
      if (typeof body.note === "string" && body.note.trim()) {
        await requirePermission("submissions:notes");
        item.internalNotes.push({
          authorId: new Types.ObjectId(actor.id),
          authorName: actor.name,
          body: body.note.trim().slice(0, 1000),
          createdAt: new Date(),
        });
      }
      if (typeof body.tag === "string" && body.tag.trim()) {
        await requirePermission("submissions:notes");
        const cleanTag = body.tag.trim().slice(0, 24);
        if (!item.tags.includes(cleanTag)) item.tags.push(cleanTag);
      }
      await item.save();
      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "item.updated", "item", id, { status: item.status });
      return Response.json({ ok: true, status: item.status });
    }

    if (prefix === "help") {
      await requirePermission("submissions:notes");
      const msg = await HelpMessage.findById(id);
      if (!msg) throw new HttpError(404, "Help message not found.");
      if (typeof body.status === "string" && ["open", "in_progress", "resolved"].includes(body.status)) {
        msg.status = body.status as "open" | "in_progress" | "resolved";
      }
      if (typeof body.note === "string" && body.note.trim()) {
        msg.internalNotes.push({
          authorId: new Types.ObjectId(actor.id),
          authorName: actor.name,
          body: body.note.trim().slice(0, 1000),
          createdAt: new Date(),
        });
      }
      await msg.save();
      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "help.updated", "help_message", id, { status: msg.status });
      return Response.json({ ok: true, status: msg.status });
    }

    if (prefix === "claim") {
      await requirePermission("submissions:notes");
      const claim = await Claim.findById(id);
      if (!claim) throw new HttpError(404, "Claim not found.");
      if (typeof body.note === "string" && body.note.trim()) {
        claim.internalNotes.push({
          authorId: new Types.ObjectId(actor.id),
          authorName: actor.name,
          body: body.note.trim().slice(0, 1000),
          createdAt: new Date(),
        });
      }
      if (typeof body.tag === "string" && body.tag.trim()) {
        const cleanTag = body.tag.trim().slice(0, 24);
        if (!claim.tags.includes(cleanTag)) claim.tags.push(cleanTag);
      }
      await claim.save();
      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "claim.noted", "claim", id);
      return Response.json({ ok: true });
    }

    throw new HttpError(400, "Unsupported submission type for update.");
  } catch (error) {
    return jsonError(error);
  }
}
