import { DPDP_NOTICE_VERSION, registerSchema } from "@/lib/campus/validation";
import { createSessionResponse } from "@/lib/server/auth";
import { hashPassword } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { ConsentRecord, User } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, requestIdentity, writeAudit } from "@/lib/server/security";

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const identity = await requestIdentity();
    await enforceRateLimit("register", identity, 20, 60 * 60 * 1000);
    const parsed = registerSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      throw new HttpError(400, firstIssue || "Enter a name, valid campus email, password (10+ chars with a number), and accept the privacy notice.");
    }
    await connectDatabase();
    const email = parsed.data.email.toLowerCase();
    if (await User.exists({ email })) throw new HttpError(409, "An account already exists for that email.");

    const now = new Date();
    const user = await User.create({
      name: parsed.data.name,
      email,
      passwordHash: await hashPassword(parsed.data.password),
      role: "student",
      department: parsed.data.department || null,
      disabledAt: null,
      twoFactorEnabled: false,
      consentVersion: DPDP_NOTICE_VERSION,
      consentAcceptedAt: now,
      isMinor: parsed.data.isMinor,
      guardianEmail: parsed.data.isMinor ? (parsed.data.guardianEmail || null) : null,
      guardianConsentAt: parsed.data.isMinor ? now : null,
    });

    await ConsentRecord.create({
      userId: user._id,
      email,
      noticeVersion: DPDP_NOTICE_VERSION,
      purposes: [
        "Report & match lost or found items",
        "Encrypted ownership verification",
        "Pickup & handover coordination",
      ],
      isMinor: parsed.data.isMinor,
      guardianEmail: parsed.data.isMinor ? (parsed.data.guardianEmail || null) : null,
      guardianApproved: true,
      acceptedAt: now,
    });

    await writeAudit({ id: user._id.toString(), email, role: "student" }, "account.created", "user", user._id.toString(), {
      role: "student",
      consentVersion: DPDP_NOTICE_VERSION,
      isMinor: parsed.data.isMinor,
    });
    return await createSessionResponse(user, 201);
  } catch (error) {
    return jsonError(error);
  }
}
