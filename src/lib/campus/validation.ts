import { z } from "zod";
import { DPDP_NOTICE_VERSION, userRoles } from "@/lib/campus/types";

export { DPDP_NOTICE_VERSION };

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128).regex(/[a-z]/i).regex(/[0-9]/),
  department: z.string().trim().max(80).optional().default(""),
  consentAccepted: z.boolean().refine((v) => v === true, { error: "Accept the DPDP privacy notice to register." }),
  isMinor: z.boolean().optional().default(false),
  guardianEmail: z.string().trim().email().max(254).optional().or(z.literal("")),
}).refine((val) => !val.isMinor || Boolean(val.guardianEmail && val.guardianEmail.includes("@")), {
  error: "Provide a parent or guardian email when registering as under 18.",
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
  totpCode: z.string().trim().optional(),
});

export const itemReportSchema = z.object({
  title: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(60),
  kind: z.enum(["lost", "found"]),
  brand: z.string().trim().max(60).optional().default(""),
  color: z.string().trim().max(40).optional().default(""),
  tags: z.array(z.string().trim().min(1).max(24)).max(8).optional().default([]),
  description: z.string().trim().min(10).max(1200),
  occurredAt: z.coerce.date().refine((date) => date.getTime() <= Date.now() + 86_400_000, { error: "Date cannot be in the future." }),
  approximateTime: z.string().trim().max(40).optional().default(""),
  location: z.string().trim().min(2).max(100),
  building: z.string().trim().max(100).optional().default(""),
  spot: z.string().trim().max(120).optional().default(""),
  condition: z.string().trim().max(120).optional().default(""),
  finderMode: z.enum(["handed_desk", "dropoff_code", "keeping_safe"]).optional(),
  custodyLocation: z.string().trim().max(100).optional().default(""),
  privateDetails: z.array(z.string().trim().min(3).max(250)).min(1).max(8),
  consentAccepted: z.boolean().optional().default(true),
});

export const claimSchema = z.object({
  itemId: z.string().regex(/^[a-f\d]{24}$/i),
  answers: z.array(z.string().trim().min(3).max(250)).min(1).max(6),
});

export const reviewSchema = z.object({
  decision: z.enum(["under_review", "approve", "reject", "verification_required"]),
  note: z.string().trim().max(500).optional().default(""),
});

export const handoverSchema = z.object({
  scheduledAt: z.coerce.date().refine((date) => date.getTime() >= Date.now() - 120_000 && date.getTime() <= Date.now() + 14 * 86_400_000),
  custodyLocation: z.string().trim().min(2).max(100),
  securityId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export const confirmHandoverSchema = z.object({
  otp: z.string().regex(/^\d{6}$/),
});

export const retentionSchema = z.object({
  days: z.coerce.number().int().min(30).max(3650),
  sessionTimeoutMinutes: z.coerce.number().int().min(15).max(10080).optional(),
  weeklySummaryEnabled: z.boolean().optional(),
});

export const disposalRequestSchema = z.object({
  itemId: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.string().trim().min(10).max(500),
});

export const verificationAnswerSchema = z.object({
  answers: z.array(z.string().trim().min(3).max(250)).min(1).max(6),
});

export const savedAlertSchema = z.object({
  query: z.string().trim().max(100).optional().default(""),
  kind: z.enum(["", "lost", "found"]).optional().default(""),
  category: z.string().trim().max(60).optional().default(""),
  building: z.string().trim().max(100).optional().default(""),
});

export const helpMessageSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  category: z.enum(["Missing Urgent Item", "Claim Verification", "Handover Schedule", "Privacy / DPDP", "Technical Issue"]),
  subject: z.string().trim().min(4).max(120),
  message: z.string().trim().min(12).max(1500),
});

export const unmaskReasonSchema = z.object({
  targetType: z.enum(["item", "claim"]),
  targetId: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.string().trim().min(8).max(400),
});

export const deletionRequestSchema = z.object({
  reason: z.string().trim().min(8).max(500),
  scope: z.enum(["anonymize", "full_delete"]).default("anonymize"),
});

export const inviteUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  role: z.enum(userRoles),
  department: z.string().trim().max(80).optional().default(""),
  temporaryPassword: z.string().min(10).max(128).regex(/[a-z]/i).regex(/[0-9]/).optional(),
});
