import { userRoles, type UserRole } from "@/lib/campus/types";

export type Permission =
  | "console:access"
  | "overview:read"
  | "analytics:read"
  | "submissions:read"
  | "submissions:export"
  | "submissions:assign"
  | "submissions:notes"
  | "items:operate"
  | "matches:manage"
  | "claims:review"
  | "claims:approve"
  | "handovers:confirm"
  | "private:unmask"
  | "people:read"
  | "people:manage"
  | "people:export"
  | "privacy:manage"
  | "retention:manage"
  | "disposals:review"
  | "audit:read"
  | "audit:export"
  | "reports:weekly";

export const ROLE_LABELS: Record<UserRole, string> = {
  student: "Student",
  staff: "Campus Staff",
  verifier: "Ownership Verifier",
  manager: "Operations Manager",
  admin: "System Administrator",
};

export const ROLE_ACCENTS: Record<UserRole, { color: string; tint: string }> = {
  student: { color: "#3ab3f8", tint: "rgb(58 179 248 / 16%)" },
  staff: { color: "#2dd4bf", tint: "rgb(45 212 191 / 16%)" },
  verifier: { color: "#8a6fd7", tint: "rgb(138 111 215 / 16%)" },
  manager: { color: "#e1b764", tint: "rgb(225 183 100 / 16%)" },
  admin: { color: "#bc5ae6", tint: "rgb(188 90 230 / 16%)" },
};

const PERMISSIONS_BY_ROLE: Record<UserRole, ReadonlySet<Permission>> = {
  student: new Set([]),
  staff: new Set([
    "console:access",
    "overview:read",
    "submissions:read",
    "submissions:assign",
    "submissions:notes",
    "items:operate",
    "matches:manage",
    "claims:review",
    "handovers:confirm",
  ]),
  verifier: new Set([
    "console:access",
    "overview:read",
    "submissions:read",
    "submissions:notes",
    "claims:review",
    "claims:approve",
    "handovers:confirm",
    "private:unmask",
    "audit:read",
  ]),
  manager: new Set([
    "console:access",
    "overview:read",
    "analytics:read",
    "submissions:read",
    "submissions:export",
    "submissions:notes",
    "people:read",
    "people:export",
    "disposals:review",
    "audit:read",
    "audit:export",
    "reports:weekly",
  ]),
  admin: new Set([
    "console:access",
    "overview:read",
    "analytics:read",
    "submissions:read",
    "submissions:export",
    "submissions:assign",
    "submissions:notes",
    "items:operate",
    "matches:manage",
    "claims:review",
    "claims:approve",
    "handovers:confirm",
    "private:unmask",
    "people:read",
    "people:manage",
    "people:export",
    "privacy:manage",
    "retention:manage",
    "disposals:review",
    "audit:read",
    "audit:export",
    "reports:weekly",
  ]),
};

export function normalizeRole(input: string | null | undefined): UserRole {
  if (!input) return "student";
  switch (input) {
    case "security":
      return "verifier";
    case "campus_admin":
      return "manager";
    case "system_admin":
      return "admin";
    default:
      return (userRoles as readonly string[]).includes(input) ? (input as UserRole) : "student";
  }
}

export function hasPermission(role: UserRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS_BY_ROLE[role]?.has(permission) ?? false;
}

export function canAccessConsole(role: UserRole | null | undefined): boolean {
  return hasPermission(role, "console:access");
}

export function rolePermissionsList(role: UserRole): Permission[] {
  return Array.from(PERMISSIONS_BY_ROLE[role] ?? []);
}

export function maskPrivateDetail(value: string, role: UserRole | null | undefined, revealed = false): string {
  if (revealed && hasPermission(role, "private:unmask")) {
    return value;
  }
  const clean = value.trim();
  if (!clean) return "••••";
  if (clean.length <= 4) return "•".repeat(clean.length);
  return `${clean.slice(0, 2)}${"•".repeat(Math.min(Math.max(clean.length - 4, 4), 18))}${clean.slice(-2)}`;
}

export function maskEmail(email: string, role: UserRole | null | undefined): string {
  if (role && hasPermission(role, "people:read")) return email;
  const [local = "", domain = ""] = email.split("@");
  if (!domain) return "••••";
  const prefix = local.slice(0, 2);
  return `${prefix}•••@${domain}`;
}
