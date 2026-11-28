import type { ClaimStatus, ItemWorkflowStatus } from "@/lib/campus/types";

export const ITEM_WORKFLOW_STEPS: readonly { key: ItemWorkflowStatus; label: string }[] = [
  { key: "reported", label: "Reported" },
  { key: "listed", label: "Listed" },
  { key: "match_suggested", label: "Match suggested" },
  { key: "claim_submitted", label: "Claim submitted" },
  { key: "verifying", label: "Verifying" },
  { key: "approved", label: "Approved" },
  { key: "ready_for_pickup", label: "Ready for pickup" },
  { key: "collected", label: "Collected" },
];

export const ITEM_STATUS_LABELS: Record<ItemWorkflowStatus, string> = {
  reported: "Reported",
  listed: "Listed",
  match_suggested: "Match suggested",
  claim_submitted: "Claim submitted",
  verifying: "Verifying",
  approved: "Approved",
  ready_for_pickup: "Ready for pickup",
  collected: "Collected",
  rejected: "Rejected",
  expired: "Expired",
  disposed: "Donated / Disposed",
};

const VALID_ITEM_TRANSITIONS: Record<ItemWorkflowStatus, readonly ItemWorkflowStatus[]> = {
  reported: ["listed", "match_suggested", "rejected"],
  listed: ["match_suggested", "claim_submitted", "expired", "disposed", "rejected"],
  match_suggested: ["listed", "claim_submitted", "verifying", "expired"],
  claim_submitted: ["verifying", "listed", "rejected"],
  verifying: ["approved", "rejected", "listed"],
  approved: ["ready_for_pickup", "verifying", "listed"],
  ready_for_pickup: ["collected", "approved", "listed"],
  collected: [],
  rejected: ["listed"],
  expired: ["disposed", "listed"],
  disposed: [],
};

export function canTransitionItemStatus(from: ItemWorkflowStatus, to: ItemWorkflowStatus): boolean {
  if (from === to) return false;
  return VALID_ITEM_TRANSITIONS[from]?.includes(to) ?? false;
}

const INBOX_ITEM_STATUSES = new Set<ItemWorkflowStatus>(["listed", "match_suggested", "verifying", "rejected", "expired"]);

export function getInboxItemStatusOptions(from: string): ItemWorkflowStatus[] {
  if (!Object.hasOwn(VALID_ITEM_TRANSITIONS, from)) return [];
  return VALID_ITEM_TRANSITIONS[from as ItemWorkflowStatus].filter((status) => INBOX_ITEM_STATUSES.has(status));
}

export function canUpdateInboxItemStatus(from: string, to: string): to is ItemWorkflowStatus {
  return getInboxItemStatusOptions(from).some((status) => status === to);
}

const VALID_CLAIM_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  submitted: ["under_review", "verification_required", "approved", "rejected", "cancelled"],
  under_review: ["verification_required", "approved", "rejected", "cancelled"],
  verification_required: ["under_review", "approved", "rejected", "cancelled"],
  approved: ["handover_scheduled", "rejected", "cancelled"],
  handover_scheduled: ["completed", "cancelled"],
  completed: [],
  rejected: [],
  cancelled: [],
};

export function canTransitionClaimStatus(from: ClaimStatus, to: ClaimStatus): boolean {
  if (from === to) return false;
  return VALID_CLAIM_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isItemOpenForPublicBoard(status: ItemWorkflowStatus): boolean {
  return status === "listed" || status === "match_suggested" || status === "claim_submitted" || status === "verifying";
}

export function isItemExpiredByAge(occurredAt: Date | string, retentionDays: number, nowMs = Date.now()): boolean {
  const ts = typeof occurredAt === "string" ? Date.parse(occurredAt) : occurredAt.getTime();
  if (!Number.isFinite(ts)) return false;
  return ts < nowMs - retentionDays * 86_400_000;
}

export function workflowStepIndex(status: ItemWorkflowStatus): number {
  const index = ITEM_WORKFLOW_STEPS.findIndex((step) => step.key === status);
  return index >= 0 ? index : 0;
}
