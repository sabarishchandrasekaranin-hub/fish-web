import "server-only";

import { getCategoryMeta } from "@/lib/campus/categories";
import { hasPermission, maskEmail } from "@/lib/campus/permissions";
import type { UnifiedSubmission, UserRole } from "@/lib/campus/types";
import { Claim, ClaimPrivateDetails, ConsentRecord, HelpMessage, Item, ItemPrivateDetails, SavedAlert, User } from "@/lib/server/models";

export async function loadUnifiedSubmissions(role: UserRole, filterType = "", filterStatus = "", search = "") {
  const canReviewProof = hasPermission(role, "private:unmask");
  const [items, claims, helpMessages, users, alerts, itemPrivates, claimPrivates, consents] = await Promise.all([
    Item.find({}).sort({ createdAt: -1 }).lean(),
    Claim.find({}).select(canReviewProof ? "+verificationScore +reviewNote" : "-verificationScore -reviewNote").sort({ createdAt: -1 }).lean(),
    HelpMessage.find({}).sort({ createdAt: -1 }).lean(),
    User.find({}).sort({ createdAt: -1 }).lean(),
    SavedAlert.find({}).sort({ createdAt: -1 }).lean(),
    ItemPrivateDetails.find({}).select("itemId").lean(),
    ClaimPrivateDetails.find({}).select("claimId").lean(),
    ConsentRecord.find({}).sort({ createdAt: 1 }).lean(),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const itemMap = new Map(items.map((i) => [i._id.toString(), i]));
  const itemsWithProof = new Set(itemPrivates.map((p) => p.itemId.toString()));
  const claimsWithProof = new Set(claimPrivates.map((p) => p.claimId.toString()));

  const rows: UnifiedSubmission[] = [];

  for (const item of items) {
    const owner = userMap.get(item.createdBy.toString());
    const assignee = item.assignedStaffId ? userMap.get(item.assignedStaffId.toString()) : null;
    const meta = getCategoryMeta(item.category);
    rows.push({
      uid: `item:${item._id.toString()}`,
      id: item._id.toString(),
      referenceCode: item.referenceCode,
      submissionType: item.kind === "lost" ? "lost_report" : "found_report",
      title: item.title,
      summary: item.description,
      status: item.status,
      submitterName: owner?.name ?? "Campus User",
      submitterEmail: owner ? maskEmail(owner.email, role) : "hidden",
      assigneeName: assignee?.name ?? null,
      assigneeId: assignee?._id.toString() ?? null,
      building: item.building || item.location,
      category: item.category,
      photoUrl: item.imageId ? `/api/images/${encodeURIComponent(item.imageId)}` : meta.illustrationUrl,
      tags: item.tags ?? [],
      notes: (item.internalNotes ?? []).map((n) => ({
        authorName: n.authorName,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
      })),
      privatePreview: itemsWithProof.has(item._id.toString()) ? ["Protected"] : null,
      fields: {
        Kind: item.kind,
        Brand: item.brand ?? "—",
        Color: item.color ?? "—",
        Spot: item.spot ?? "—",
        Condition: item.condition ?? "—",
        ShelfCode: item.shelfCode ?? "Unassigned",
        Custody: item.custodyLocation ?? item.building,
        FinderMode: item.finderMode ?? "—",
        Occurred: item.occurredAt.toISOString().slice(0, 10),
      },
      createdAt: item.createdAt.toISOString(),
    });
  }

  for (const claim of claims) {
    const claimant = userMap.get(claim.claimantId.toString());
    const item = itemMap.get(claim.itemId.toString());
    rows.push({
      uid: `claim:${claim._id.toString()}`,
      id: claim._id.toString(),
      referenceCode: claim.referenceCode,
      submissionType: "claim",
      title: `Claim for ${item?.title ?? "Found item"}`,
      summary: canReviewProof ? (claim.reviewNote ?? `Automated proof signal: ${claim.verificationScore}%`) : "Ownership claim",
      status: claim.status,
      submitterName: claimant?.name ?? "Claimant",
      submitterEmail: claimant ? maskEmail(claimant.email, role) : "hidden",
      assigneeName: null,
      assigneeId: null,
      building: item?.building ?? item?.location ?? null,
      category: item?.category ?? null,
      photoUrl: item?.imageId ? `/api/images/${encodeURIComponent(item.imageId)}` : item ? getCategoryMeta(item.category).illustrationUrl : null,
      tags: claim.tags ?? [],
      notes: (claim.internalNotes ?? []).map((n) => ({
        authorName: n.authorName,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
      })),
      privatePreview: claimsWithProof.has(claim._id.toString()) ? ["Protected"] : null,
      fields: {
        ItemRef: item?.referenceCode ?? "—",
        ItemTitle: item?.title ?? "—",
        Score: canReviewProof ? `${claim.verificationScore}%` : "Masked",
      },
      createdAt: claim.createdAt.toISOString(),
    });
  }

  for (const help of helpMessages) {
    const assignee = help.assignedTo ? userMap.get(help.assignedTo.toString()) : null;
    rows.push({
      uid: `help:${help._id.toString()}`,
      id: help._id.toString(),
      referenceCode: help.referenceCode,
      submissionType: "help_message",
      title: help.subject,
      summary: help.message,
      status: help.status,
      submitterName: help.name,
      submitterEmail: maskEmail(help.email, role),
      assigneeName: assignee?.name ?? null,
      assigneeId: assignee?._id.toString() ?? null,
      building: "Central Help Desk",
      category: help.category,
      photoUrl: null,
      tags: help.tags ?? [],
      notes: (help.internalNotes ?? []).map((n) => ({
        authorName: n.authorName,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
      })),
      privatePreview: null,
      fields: {
        Topic: help.category,
        Subject: help.subject,
      },
      createdAt: help.createdAt.toISOString(),
    });
  }

  const consentByUser = new Map(consents.map((c) => [c.userId.toString(), c]));

  for (const u of users) {
    const consent = consentByUser.get(u._id.toString());
    rows.push({
      uid: `signup:${u._id.toString()}`,
      id: u._id.toString(),
      referenceCode: `USR-${u._id.toString().slice(-5).toUpperCase()}`,
      submissionType: "signup",
      title: `${u.name} (${u.role})`,
      summary: `Consent ${u.consentVersion ?? "DPDP-2026.1"} · Department: ${u.department ?? "General"}`,
      status: u.disabledAt ? "deactivated" : "active",
      submitterName: u.name,
      submitterEmail: maskEmail(u.email, role),
      assigneeName: null,
      assigneeId: null,
      building: u.department ?? "Campus",
      category: u.role,
      photoUrl: null,
      tags: u.isMinor ? ["minor-consent"] : [],
      notes: [],
      privatePreview: null,
      fields: {
        Role: u.role,
        TwoFactor: u.twoFactorEnabled ? "Enabled" : "Off",
        ConsentVersion: consent?.noticeVersion ?? u.consentVersion ?? "DPDP-2026.1",
        Minor: u.isMinor ? `Yes (Guardian: ${maskEmail(u.guardianEmail ?? "", role)})` : "No",
      },
      createdAt: u.createdAt.toISOString(),
    });
  }

  for (const alert of alerts) {
    const owner = userMap.get(alert.userId.toString());
    rows.push({
      uid: `alert:${alert._id.toString()}`,
      id: alert._id.toString(),
      referenceCode: `ALT-${alert._id.toString().slice(-5).toUpperCase()}`,
      submissionType: "alert_subscription",
      title: `Alert: ${alert.query || alert.category || alert.building || "All items"}`,
      summary: `Kind: ${alert.kind || "any"} · Category: ${alert.category || "any"} · Building: ${alert.building || "any"}`,
      status: alert.active ? "active" : "paused",
      submitterName: owner?.name ?? "Subscriber",
      submitterEmail: maskEmail(alert.email, role),
      assigneeName: null,
      assigneeId: null,
      building: alert.building || null,
      category: alert.category || null,
      photoUrl: null,
      tags: [],
      notes: [],
      privatePreview: null,
      fields: {
        Query: alert.query || "—",
        Category: alert.category || "Any",
        Building: alert.building || "Any",
      },
      createdAt: alert.createdAt.toISOString(),
    });
  }

  let filtered = rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  if (filterType) {
    filtered = filtered.filter((r) => r.submissionType === filterType);
  }
  if (filterStatus) {
    filtered = filtered.filter((r) => r.status === filterStatus);
  }
  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.referenceCode.toLowerCase().includes(q) ||
        r.submitterName.toLowerCase().includes(q) ||
        (r.building ?? "").toLowerCase().includes(q),
    );
  }

  return filtered;
}
