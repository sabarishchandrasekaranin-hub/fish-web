import { Types } from "mongoose";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { CustodyRecordModel, DisposalRecordModel, Item } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function PATCH(request: Request, { params }: { params: Promise<{ disposalId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("disposals:review");
    const { disposalId } = await params;
    if (!Types.ObjectId.isValid(disposalId)) throw new HttpError(404, "Disposal request not found.");
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || !("action" in body) || !["approve", "reject", "complete"].includes(String(body.action))) {
      throw new HttpError(400, "Choose approve, reject, or complete.");
    }
    const action = String(body.action);
    if (action !== "reject" && admin.role !== "admin") throw new HttpError(403, "Only administrators can approve or complete disposal.");
    await connectDatabase();
    const record = await DisposalRecordModel.findById(disposalId);
    if (!record) throw new HttpError(404, "Disposal request not found.");
    const adminId = new Types.ObjectId(admin.id);

    if (action === "approve") {
      if (record.status !== "requested") throw new HttpError(409, "This request is no longer awaiting approvals.");
      if (record.requestedBy.equals(adminId)) throw new HttpError(403, "The requester cannot approve their own disposal request.");
      if (record.approvals.some((id) => id.equals(adminId))) throw new HttpError(409, "Your approval is already recorded.");
      record.approvals.push(adminId);
      if (record.approvals.length >= 2) record.status = "approved";
      await record.save();
    } else if (action === "reject") {
      if (record.status !== "requested") throw new HttpError(409, "Only pending requests can be rejected.");
      record.status = "rejected";
      await record.save();
    } else {
      if (record.status !== "approved") throw new HttpError(409, "Disposal requires two separate approvals.");
      if (!record.approvals.some((id) => id.equals(adminId))) throw new HttpError(403, "An approver must complete this disposal.");
      const item = await Item.findOneAndUpdate({
        _id: record.itemId,
        kind: "found",
        status: { $in: ["reported", "listed", "match_suggested", "expired", "found"] },
        approvedClaimId: null,
      }, { $set: { status: "disposed" } }, { new: true });
      if (!item) throw new HttpError(409, "This item is no longer eligible for disposal.");
      record.status = "completed";
      record.completedAt = new Date();
      await record.save();
      await CustodyRecordModel.create({
        itemId: item._id,
        action: "disposed",
        location: item.custodyLocation ?? item.location,
        actorId: adminId,
        handoverId: null,
        note: record.reason,
      });
    }

    const auditAction = action === "approve" ? "disposal.approved" : action === "reject" ? "disposal.rejected" : "disposal.completed";
    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, auditAction, "disposal_record", record._id.toString(), {
      itemId: record.itemId.toString(),
      approvals: record.approvals.length,
    });
    return Response.json({ disposal: { id: record._id.toString(), status: record.status, approvalCount: record.approvals.length } });
  } catch (error) {
    return jsonError(error);
  }
}
