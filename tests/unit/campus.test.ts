import { describe, expect, it } from "vitest";
import { hasPermission, maskEmail, maskPrivateDetail, normalizeRole } from "@/lib/campus/permissions";
import { canTransitionClaimStatus, canTransitionItemStatus, canUpdateInboxItemStatus, isItemExpiredByAge } from "@/lib/campus/workflow";
import { registerSchema, unmaskReasonSchema } from "@/lib/campus/validation";
import { suggestCategoryFromText } from "@/lib/campus/categories";
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from "@/lib/server/exports";
import { scoreItemPair } from "@/lib/server/items";

describe("Campus Permissions Matrix & Masking", () => {
  it("grants granular least-privilege capabilities per role", () => {
    expect(hasPermission("student", "console:access")).toBe(false);
    expect(hasPermission("student", "private:unmask")).toBe(false);

    expect(hasPermission("staff", "console:access")).toBe(true);
    expect(hasPermission("staff", "items:operate")).toBe(true);
    expect(hasPermission("staff", "private:unmask")).toBe(false);
    expect(hasPermission("staff", "people:manage")).toBe(false);

    expect(hasPermission("verifier", "private:unmask")).toBe(true);
    expect(hasPermission("verifier", "claims:approve")).toBe(true);
    expect(hasPermission("verifier", "retention:manage")).toBe(false);

    expect(hasPermission("manager", "analytics:read")).toBe(true);
    expect(hasPermission("manager", "submissions:export")).toBe(true);
    expect(hasPermission("manager", "private:unmask")).toBe(false);
    expect(hasPermission("manager", "people:manage")).toBe(false);

    expect(hasPermission("admin", "private:unmask")).toBe(true);
    expect(hasPermission("admin", "people:manage")).toBe(true);
    expect(hasPermission("admin", "privacy:manage")).toBe(true);
  });

  it("masks private verification secrets and emails by role and reveal flag", () => {
    expect(maskPrivateDetail("Serial XZ-9910-KP", "staff", true)).toContain("•");
    expect(maskPrivateDetail("Serial XZ-9910-KP", "verifier", false)).toContain("•");
    expect(maskPrivateDetail("Serial XZ-9910-KP", "verifier", true)).toBe("Serial XZ-9910-KP");
    expect(maskEmail("student@campus.edu", "staff")).toBe("st•••@campus.edu");
    expect(maskEmail("student@campus.edu", "manager")).toBe("student@campus.edu");
    expect(normalizeRole("security")).toBe("verifier");
    expect(normalizeRole("system_admin")).toBe("admin");
  });
});

describe("Status State Machines & Retention Rules", () => {
  it("rejects illegal item and claim transitions", () => {
    expect(canTransitionItemStatus("reported", "listed")).toBe(true);
    expect(canTransitionItemStatus("ready_for_pickup", "collected")).toBe(true);
    expect(canTransitionItemStatus("collected", "listed")).toBe(false);
    expect(canTransitionItemStatus("disposed", "listed")).toBe(false);
    expect(canTransitionItemStatus("listed", "listed")).toBe(false);

    expect(canTransitionClaimStatus("submitted", "approved")).toBe(true);
    expect(canTransitionClaimStatus("completed", "approved")).toBe(false);
    expect(canTransitionClaimStatus("rejected", "approved")).toBe(false);
  });

  it("identifies expired items past retention days cleanly", () => {
    const now = Date.parse("2026-11-28T00:00:00Z");
    const oldItem = new Date(now - 200 * 86_400_000);
    const freshItem = new Date(now - 10 * 86_400_000);
    expect(isItemExpiredByAge(oldItem, 180, now)).toBe(true);
    expect(isItemExpiredByAge(freshItem, 180, now)).toBe(false);
  });

  it("keeps claim approval, pickup and disposal in their dedicated workflows", () => {
    expect(canUpdateInboxItemStatus("reported", "listed")).toBe(true);
    expect(canUpdateInboxItemStatus("verifying", "approved")).toBe(false);
    expect(canUpdateInboxItemStatus("approved", "ready_for_pickup")).toBe(false);
    expect(canUpdateInboxItemStatus("ready_for_pickup", "collected")).toBe(false);
    expect(canUpdateInboxItemStatus("expired", "disposed")).toBe(false);
    expect(canUpdateInboxItemStatus("constructor", "listed")).toBe(false);
  });
});

describe("Matching Engine & Category Suggestions", () => {
  it("scores matching lost and found pairs strongly while preserving low overlap on unrelated items", () => {
    const now = new Date("2026-11-20T12:00:00Z");
    const lost = {
      title: "Space Gray MacBook Sleeve",
      description: "Magnetic navy laptop sleeve with dongle inside",
      category: "Electronics",
      location: "Main Library",
      building: "Main Library",
      occurredAt: now,
      approximateTime: "Afternoon",
      brand: "Apple",
      color: "Navy",
    };
    const foundMatch = {
      ...lost,
      title: "Found MacBook 13 Sleeve",
      occurredAt: new Date(now.getTime() + 86_400_000),
    };
    const unrelated = {
      ...lost,
      title: "Cyan Water Bottle",
      description: "Hydro flask left on outdoor track",
      category: "Water Bottles",
      building: "Sports Complex",
      brand: "Hydro Flask",
      occurredAt: new Date(now.getTime() - 25 * 86_400_000),
    };

    const high = scoreItemPair(lost, foundMatch);
    const low = scoreItemPair(lost, unrelated);
    expect(high.score).toBeGreaterThanOrEqual(70);
    expect(low.score).toBeLessThan(25);
    expect(suggestCategoryFromText("Lost my MacBook charger near desk")).toBe("Electronics");
  });
});

describe("DPDP Validation & Export Formats", () => {
  it("enforces DPDP consent and minor guardian rules on signup and reason on unmask", () => {
    const missingConsent = registerSchema.safeParse({
      name: "Test User",
      email: "test@campus.edu",
      password: "Password123",
      consentAccepted: false,
    });
    expect(missingConsent.success).toBe(false);

    const minorWithoutGuardian = registerSchema.safeParse({
      name: "Young Student",
      email: "young@campus.edu",
      password: "Password123",
      consentAccepted: true,
      isMinor: true,
      guardianEmail: "",
    });
    expect(minorWithoutGuardian.success).toBe(false);

    const briefReason = unmaskReasonSchema.safeParse({
      targetType: "claim",
      targetId: "507f1f77bcf86cd799439011",
      reason: "short",
    });
    expect(briefReason.success).toBe(false);
  });

  it("generates sanitized CSV, OOXML XLSX zip, and ISO PDF buffers", () => {
    const csv = buildCsvBuffer(["Ref", "Note"], [["LF-1", "=HYPERLINK(1)"]]).toString("utf8");
    expect(csv).toContain("'=HYPERLINK");

    const xlsx = buildXlsxBuffer("Inbox", ["Ref", "Title"], [["LF-1", "Blue Wallet"]]);
    expect(xlsx[0]).toBe(0x50); // P
    expect(xlsx[1]).toBe(0x4b); // K

    const pdf = buildPdfBuffer("Audit Log", "Generated", ["Line 1"]).toString("utf8");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.trim().endsWith("%%EOF")).toBe(true);
  });
});
