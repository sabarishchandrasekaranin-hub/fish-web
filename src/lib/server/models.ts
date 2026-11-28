import "server-only";

import { model, models, Schema, type Model, type Types } from "mongoose";
import { sqliteModel } from "./sqlite-store";
import { itemWorkflowStatuses, userRoles, type ClaimStatus, type FinderMode, type ItemKind, type ItemStatus, type UserRole } from "@/lib/campus/types";

interface Timestamped {
  createdAt: Date;
  updatedAt: Date;
}

export interface InternalNoteRecord {
  authorId: Types.ObjectId;
  authorName: string;
  body: string;
  createdAt: Date;
}

export interface UserRecord extends Timestamped {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole | "security" | "campus_admin" | "system_admin";
  department: string | null;
  phone: string | null;
  disabledAt: Date | null;
  twoFactorEnabled: boolean;
  twoFactorSecretEnc: string | null;
  lastLoginAt: Date | null;
  consentVersion: string | null;
  consentAcceptedAt: Date | null;
  isMinor: boolean;
  guardianEmail: string | null;
  guardianConsentAt: Date | null;
}

export interface SessionRecord {
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  lastActivityAt: Date;
  createdAt: Date;
}

export interface ItemRecord extends Timestamped {
  referenceCode: string;
  title: string;
  category: string;
  kind: ItemKind;
  status: ItemStatus;
  brand: string | null;
  color: string | null;
  tags: string[];
  location: string;
  building: string;
  spot: string | null;
  occurredAt: Date;
  approximateTime: string | null;
  description: string;
  condition: string | null;
  finderMode: FinderMode | null;
  shelfCode: string | null;
  imageId: string | null;
  createdBy: Types.ObjectId;
  assignedStaffId: Types.ObjectId | null;
  approvedClaimId: Types.ObjectId | null;
  custodyLocation: string | null;
  slaDueAt: Date | null;
  expiresAt: Date | null;
  returnedAt: Date | null;
  internalNotes: InternalNoteRecord[];
}

export interface ItemPrivateRecord extends Timestamped {
  itemId: Types.ObjectId;
  encryptedFacts: string;
  iv: string;
  authTag: string;
}

export interface ClaimRecord extends Timestamped {
  referenceCode: string;
  itemId: Types.ObjectId;
  claimantId: Types.ObjectId;
  status: ClaimStatus;
  verificationScore: number;
  reviewerId: Types.ObjectId | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  slaDueAt: Date | null;
  tags: string[];
  internalNotes: InternalNoteRecord[];
}

export interface ClaimPrivateRecord extends Timestamped {
  claimId: Types.ObjectId;
  encryptedAnswers: string;
  iv: string;
  authTag: string;
  proofImageIds: string[];
}

export interface MatchRecord extends Timestamped {
  itemId: Types.ObjectId;
  matchItemId: Types.ObjectId;
  score: number;
  reasons: string[];
  state: "suggested" | "reviewed" | "dismissed" | "linked";
  reviewerId: Types.ObjectId | null;
}

export interface ImageRecord extends Timestamped {
  assetId: string;
  filePath: string;
  ownerId: Types.ObjectId;
  contentType: "image/webp";
  bytes: number;
  public: boolean;
}

export interface NotificationRecord extends Timestamped {
  userId: Types.ObjectId;
  kind: string;
  message: string;
  href: string | null;
  readAt: Date | null;
}

export interface AuditRecord {
  actorId: Types.ObjectId | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: Date;
}

export interface HandoverRecord extends Timestamped {
  claimId: Types.ObjectId;
  itemId: Types.ObjectId;
  claimantId: Types.ObjectId;
  assignedSecurityId: Types.ObjectId;
  claimantAcknowledgedAt: Date | null;
  scheduledAt: Date;
  custodyLocation: string;
  qrToken: string;
  otpHash: string;
  otpCiphertext: string;
  otpIv: string;
  otpAuthTag: string;
  otpExpiresAt: Date;
  status: "scheduled" | "completed" | "cancelled";
  confirmedBy: Types.ObjectId | null;
  confirmedAt: Date | null;
}

export interface CustodyRecord {
  itemId: Types.ObjectId;
  action: "received" | "moved" | "returned" | "disposed";
  location: string;
  actorId: Types.ObjectId;
  handoverId: Types.ObjectId | null;
  note: string | null;
  createdAt: Date;
}

export interface DisposalRecord extends Timestamped {
  itemId: Types.ObjectId;
  requestedBy: Types.ObjectId;
  reason: string;
  approvals: Types.ObjectId[];
  status: "requested" | "approved" | "completed" | "rejected";
  completedAt: Date | null;
}

export interface CatalogRecord extends Timestamped {
  name: string;
  active: boolean;
}

export interface CampusSettingsRecord extends Timestamped {
  key: "default";
  days: number;
  sessionTimeoutMinutes: number;
  weeklySummaryEnabled: boolean;
  weeklySummaryLastSentAt: Date | null;
  updatedBy: Types.ObjectId | null;
}

export interface SavedAlertRecord extends Timestamped {
  userId: Types.ObjectId;
  email: string;
  query: string;
  kind: string;
  category: string;
  building: string;
  active: boolean;
  lastTriggeredAt: Date | null;
}

export interface TrackSubscriptionRecord extends Timestamped {
  referenceCode: string;
  email: string;
  active: boolean;
}

export interface HelpMessageRecord extends Timestamped {
  referenceCode: string;
  userId: Types.ObjectId | null;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  assignedTo: Types.ObjectId | null;
  tags: string[];
  internalNotes: InternalNoteRecord[];
}

export interface ConsentRecord extends Timestamped {
  userId: Types.ObjectId;
  email: string;
  noticeVersion: string;
  purposes: string[];
  isMinor: boolean;
  guardianEmail: string | null;
  guardianApproved: boolean;
  acceptedAt: Date;
  withdrawnAt: Date | null;
}

export interface DeletionRequestRecord extends Timestamped {
  userId: Types.ObjectId;
  email: string;
  reason: string;
  scope: "anonymize" | "full_delete";
  status: "pending" | "approved" | "completed" | "rejected";
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  completedAt: Date | null;
}

interface RateLimitRecord {
  bucketKey: string;
  count: number;
  resetAt: Date;
}

const internalNoteSubSchema = new Schema<InternalNoteRecord>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    authorName: { type: String, required: true, maxlength: 80 },
    body: { type: String, required: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: [...userRoles, "security", "campus_admin", "system_admin"], default: "student" },
    department: { type: String, default: null, maxlength: 80 },
    phone: { type: String, default: null, maxlength: 40 },
    disabledAt: { type: Date, default: null },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecretEnc: { type: String, default: null, select: false },
    lastLoginAt: { type: Date, default: null },
    consentVersion: { type: String, default: "DPDP-2026.1" },
    consentAcceptedAt: { type: Date, default: null },
    isMinor: { type: Boolean, default: false },
    guardianEmail: { type: String, default: null, maxlength: 254 },
    guardianConsentAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "users" },
);

const sessionSchema = new Schema<SessionRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "sessions" },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const itemSchema = new Schema<ItemRecord>(
  {
    referenceCode: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    kind: { type: String, enum: ["lost", "found"], required: true },
    status: { type: String, enum: [...itemWorkflowStatuses, "lost", "found", "returned", "archived"], default: "listed" },
    brand: { type: String, default: null, maxlength: 60 },
    color: { type: String, default: null, maxlength: 40 },
    tags: { type: [String], default: [] },
    location: { type: String, required: true, trim: true, maxlength: 100 },
    building: { type: String, required: true, trim: true, maxlength: 100 },
    spot: { type: String, default: null, trim: true, maxlength: 120 },
    occurredAt: { type: Date, required: true, index: true },
    approximateTime: { type: String, default: null, maxlength: 40 },
    description: { type: String, required: true, trim: true, maxlength: 1200 },
    condition: { type: String, default: null, maxlength: 120 },
    finderMode: { type: String, enum: ["handed_desk", "dropoff_code", "keeping_safe", null], default: null },
    shelfCode: { type: String, default: null, maxlength: 40 },
    imageId: { type: String, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedStaffId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedClaimId: { type: Schema.Types.ObjectId, ref: "Claim", default: null, select: false },
    custodyLocation: { type: String, default: null, maxlength: 100 },
    slaDueAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    returnedAt: { type: Date, default: null },
    internalNotes: { type: [internalNoteSubSchema], default: [] },
  },
  { timestamps: true, collection: "items" },
);
itemSchema.index(
  { title: "text", description: "text", brand: "text", color: "text", spot: "text", referenceCode: "text" },
  { weights: { title: 6, brand: 4, referenceCode: 5, spot: 3, description: 1 }, name: "public_item_search" },
);
itemSchema.index({ status: 1, kind: 1, category: 1, building: 1, occurredAt: -1 });

const itemPrivateSchema = new Schema<ItemPrivateRecord>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, unique: true },
    encryptedFacts: { type: String, required: true, select: false },
    iv: { type: String, required: true, select: false },
    authTag: { type: String, required: true, select: false },
  },
  { timestamps: true, collection: "item_private_details" },
);

const claimSchema = new Schema<ClaimRecord>(
  {
    referenceCode: { type: String, required: true, unique: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    claimantId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: {
      type: String,
      enum: ["submitted", "under_review", "verification_required", "approved", "rejected", "handover_scheduled", "completed", "cancelled"],
      default: "submitted",
    },
    verificationScore: { type: Number, min: 0, max: 100, default: 0, select: false },
    reviewerId: { type: Schema.Types.ObjectId, ref: "User", default: null, select: false },
    reviewNote: { type: String, default: null, maxlength: 500, select: false },
    reviewedAt: { type: Date, default: null, select: false },
    slaDueAt: { type: Date, default: null },
    tags: { type: [String], default: [] },
    internalNotes: { type: [internalNoteSubSchema], default: [] },
  },
  { timestamps: true, collection: "claims" },
);
claimSchema.index({ itemId: 1, claimantId: 1, status: 1 });

const claimPrivateSchema = new Schema<ClaimPrivateRecord>(
  {
    claimId: { type: Schema.Types.ObjectId, ref: "Claim", required: true, unique: true },
    encryptedAnswers: { type: String, required: true, select: false },
    iv: { type: String, required: true, select: false },
    authTag: { type: String, required: true, select: false },
    proofImageIds: { type: [String], default: [] },
  },
  { timestamps: true, collection: "claim_private_details" },
);

const matchSchema = new Schema<MatchRecord>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    matchItemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    reasons: { type: [String], default: [] },
    state: { type: String, enum: ["suggested", "reviewed", "dismissed", "linked"], default: "suggested" },
    reviewerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, collection: "match_suggestions" },
);
matchSchema.index({ itemId: 1, matchItemId: 1 }, { unique: true });

const imageSchema = new Schema<ImageRecord>(
  {
    assetId: { type: String, required: true, unique: true },
    filePath: { type: String, required: true, select: false },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    contentType: { type: String, enum: ["image/webp"], default: "image/webp" },
    bytes: { type: Number, required: true },
    public: { type: Boolean, default: false },
  },
  { timestamps: true, collection: "images" },
);

const notificationSchema = new Schema<NotificationRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, required: true, maxlength: 40 },
    message: { type: String, required: true, maxlength: 500 },
    href: { type: String, default: null, maxlength: 200 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "notifications" },
);

const auditSchema = new Schema<AuditRecord>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorEmail: { type: String, default: null, maxlength: 254 },
    actorRole: { type: String, default: null, maxlength: 40 },
    action: { type: String, required: true, maxlength: 80 },
    targetType: { type: String, required: true, maxlength: 80 },
    targetId: { type: String, default: null, maxlength: 100 },
    reason: { type: String, default: null, maxlength: 400 },
    metadata: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false, minimize: false, collection: "audit_entries" },
);

const handoverSchema = new Schema<HandoverRecord>(
  {
    claimId: { type: Schema.Types.ObjectId, ref: "Claim", required: true },
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    claimantId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    assignedSecurityId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    claimantAcknowledgedAt: { type: Date, default: null },
    scheduledAt: { type: Date, required: true },
    custodyLocation: { type: String, required: true, maxlength: 100 },
    qrToken: { type: String, required: true, unique: true },
    otpHash: { type: String, required: true, select: false },
    otpCiphertext: { type: String, required: true, select: false },
    otpIv: { type: String, required: true, select: false },
    otpAuthTag: { type: String, required: true, select: false },
    otpExpiresAt: { type: Date, required: true, select: false },
    status: { type: String, enum: ["scheduled", "completed", "cancelled"], default: "scheduled" },
    confirmedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    confirmedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "handovers" },
);
handoverSchema.index({ claimId: 1 }, { unique: true, partialFilterExpression: { status: "scheduled" } });

const custodySchema = new Schema<CustodyRecord>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    action: { type: String, enum: ["received", "moved", "returned", "disposed"], required: true },
    location: { type: String, required: true, maxlength: 100 },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    handoverId: { type: Schema.Types.ObjectId, ref: "Handover", default: null },
    note: { type: String, default: null, maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "custody_records" },
);

const disposalSchema = new Schema<DisposalRecord>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true, maxlength: 500 },
    approvals: [{ type: Schema.Types.ObjectId, ref: "User" }],
    status: { type: String, enum: ["requested", "approved", "completed", "rejected"], default: "requested" },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "disposal_records" },
);

const categorySchema = new Schema<CatalogRecord>(
  { name: { type: String, required: true, unique: true }, active: { type: Boolean, default: true } },
  { timestamps: true, collection: "categories" },
);

const locationSchema = new Schema<CatalogRecord>(
  { name: { type: String, required: true, unique: true }, active: { type: Boolean, default: true } },
  { timestamps: true, collection: "campus_locations" },
);

const retentionSchema = new Schema<CampusSettingsRecord>(
  {
    key: { type: String, enum: ["default"], default: "default", unique: true },
    days: { type: Number, required: true, min: 30, max: 3650, default: 180 },
    sessionTimeoutMinutes: { type: Number, required: true, min: 15, max: 10080, default: 480 },
    weeklySummaryEnabled: { type: Boolean, default: true },
    weeklySummaryLastSentAt: { type: Date, default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, collection: "retention_config" },
);

const savedAlertSchema = new Schema<SavedAlertRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, maxlength: 254 },
    query: { type: String, default: "", maxlength: 100 },
    kind: { type: String, default: "", maxlength: 20 },
    category: { type: String, default: "", maxlength: 60 },
    building: { type: String, default: "", maxlength: 100 },
    active: { type: Boolean, default: true },
    lastTriggeredAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "saved_alerts" },
);

const trackSubscriptionSchema = new Schema<TrackSubscriptionRecord>(
  {
    referenceCode: { type: String, required: true, index: true, maxlength: 40 },
    email: { type: String, required: true, lowercase: true, maxlength: 254 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "track_subscriptions" },
);
trackSubscriptionSchema.index({ referenceCode: 1, email: 1 }, { unique: true });

const helpMessageSchema = new Schema<HelpMessageRecord>(
  {
    referenceCode: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 1500 },
    status: { type: String, enum: ["open", "in_progress", "resolved"], default: "open" },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    tags: { type: [String], default: [] },
    internalNotes: { type: [internalNoteSubSchema], default: [] },
  },
  { timestamps: true, collection: "help_messages" },
);

const consentSchema = new Schema<ConsentRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, maxlength: 254 },
    noticeVersion: { type: String, required: true, maxlength: 40 },
    purposes: { type: [String], default: [] },
    isMinor: { type: Boolean, default: false },
    guardianEmail: { type: String, default: null, maxlength: 254 },
    guardianApproved: { type: Boolean, default: true },
    acceptedAt: { type: Date, default: Date.now },
    withdrawnAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "consent_records" },
);

const deletionRequestSchema = new Schema<DeletionRequestRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, maxlength: 254 },
    reason: { type: String, required: true, maxlength: 500 },
    scope: { type: String, enum: ["anonymize", "full_delete"], default: "anonymize" },
    status: { type: String, enum: ["pending", "approved", "completed", "rejected"], default: "pending" },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "deletion_requests" },
);

const rateLimitSchema = new Schema<RateLimitRecord>(
  {
    bucketKey: { type: String, required: true, unique: true },
    count: { type: Number, required: true, default: 0 },
    resetAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "rate_limit_buckets" },
);
rateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

function cachedModel<T>(name: Parameters<typeof sqliteModel>[0], schema: Schema<T>): Model<T> {
  const shape = (models[name] as Model<T> | undefined) ?? model<T>(name, schema);
  return sqliteModel(name, shape);
}

export const User = cachedModel("User", userSchema);
export const Session = cachedModel("Session", sessionSchema);
export const Item = cachedModel("Item", itemSchema);
export const ItemPrivateDetails = cachedModel("ItemPrivateDetails", itemPrivateSchema);
export const Claim = cachedModel("Claim", claimSchema);
export const ClaimPrivateDetails = cachedModel("ClaimPrivateDetails", claimPrivateSchema);
export const MatchSuggestion = cachedModel("MatchSuggestion", matchSchema);
export const ImageAsset = cachedModel("ImageAsset", imageSchema);
export const Notification = cachedModel("Notification", notificationSchema);
export const AuditEntry = cachedModel("AuditEntry", auditSchema);
export const Handover = cachedModel("Handover", handoverSchema);
export const CustodyRecordModel = cachedModel("CustodyRecord", custodySchema);
export const DisposalRecordModel = cachedModel("DisposalRecord", disposalSchema);
export const Category = cachedModel("Category", categorySchema);
export const CampusLocation = cachedModel("CampusLocation", locationSchema);
export const RetentionConfig = cachedModel("RetentionConfig", retentionSchema);
export const SavedAlert = cachedModel("SavedAlert", savedAlertSchema);
export const TrackSubscription = cachedModel("TrackSubscription", trackSubscriptionSchema);
export const HelpMessage = cachedModel("HelpMessage", helpMessageSchema);
export const ConsentRecord = cachedModel("ConsentRecord", consentSchema);
export const DeletionRequest = cachedModel("DeletionRequest", deletionRequestSchema);
export const RateLimitBucket = cachedModel("RateLimitBucket", rateLimitSchema);
