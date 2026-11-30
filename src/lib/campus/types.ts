export const DPDP_NOTICE_VERSION = "DPDP-2026.1";

export const itemCategories = [
  "Electronics",
  "Keys and Access cards",
  "Wallet",
  "IDs and Documents",
  "Bags and Backpacks",
  "Clothing and Outerwear",
  "Books and Notes",
  "Bottles and Lunch boxes",
  "Sports and Lab gear",
  "Accessories and Other",
] as const;

export type ItemCategory = (typeof itemCategories)[number];

export const campusLocations = [
  "Main Library",
  "Science Block",
  "Student Center",
  "North Cafeteria",
  "Sports Complex",
  "Engineering Wing",
  "Auditorium",
  "West Hostels",
  "Admin Building",
  "Transit Hub",
] as const;

export type CampusLocationName = (typeof campusLocations)[number];

export const userRoles = ["student", "staff", "verifier", "manager", "admin"] as const;
export type UserRole = (typeof userRoles)[number];

export type ItemKind = "lost" | "found";

export const itemWorkflowStatuses = [
  "reported",
  "listed",
  "match_suggested",
  "claim_submitted",
  "verifying",
  "approved",
  "ready_for_pickup",
  "collected",
  "rejected",
  "expired",
  "disposed",
] as const;

export type ItemWorkflowStatus = (typeof itemWorkflowStatuses)[number];
export type ItemStatus = ItemWorkflowStatus | "lost" | "found" | "returned" | "archived";

export type ClaimStatus =
  | "submitted"
  | "under_review"
  | "verification_required"
  | "approved"
  | "rejected"
  | "handover_scheduled"
  | "completed"
  | "cancelled";

export type FinderMode = "handed_desk" | "dropoff_code" | "keeping_safe";

export interface PublicItem {
  id: string;
  referenceCode: string;
  title: string;
  category: string;
  kind: ItemKind;
  status: ItemWorkflowStatus;
  brand: string | null;
  color: string | null;
  subType?: string | null;
  tags: string[];
  location: string;
  building: string;
  spot: string | null;
  occurredAt: string;
  approximateTime: string | null;
  description: string;
  condition: string | null;
  finderMode: FinderMode | null;
  imageUrl: string | null;
  illustrationUrl: string;
  createdAt: string;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department?: string | null;
  twoFactorEnabled?: boolean;
  consentVersion?: string | null;
}

export interface MatchView {
  id: string;
  item: PublicItem;
  score: number;
  reasons: string[];
  state: "suggested" | "reviewed" | "dismissed" | "linked";
  createdAt: string;
}

export interface PublicStats {
  reported: number;
  returned: number;
  openFound: number;
  handovers: number;
}

export interface UnifiedSubmission {
  uid: string;
  id: string;
  referenceCode: string;
  submissionType: "lost_report" | "found_report" | "claim" | "help_message" | "signup" | "alert_subscription";
  title: string;
  summary: string;
  status: string;
  submitterName: string;
  submitterEmail: string;
  assigneeName: string | null;
  assigneeId: string | null;
  building: string | null;
  category: string | null;
  photoUrl: string | null;
  tags: string[];
  notes: Array<{ authorName: string; body: string; createdAt: string }>;
  privatePreview: string[] | null;
  fields: Record<string, string>;
  createdAt: string;
}
