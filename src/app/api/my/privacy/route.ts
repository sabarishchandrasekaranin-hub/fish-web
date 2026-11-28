import { Types } from "mongoose";
import { deletionRequestSchema } from "@/lib/campus/validation";
import { generateTotpSecret, requireUser, verifyTotpCode } from "@/lib/server/auth";
import { decryptText, encryptText } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { ConsentRecord, DeletionRequest, Session, User } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET() {
  try {
    const user = await requireUser();
    await connectDatabase();
    const [consents, deletions, dbUser] = await Promise.all([
      ConsentRecord.find({ userId: user.id }).sort({ createdAt: -1 }).limit(20).lean(),
      DeletionRequest.find({ userId: user.id }).sort({ createdAt: -1 }).limit(10).lean(),
      User.findById(user.id).select("twoFactorEnabled isMinor guardianEmail consentVersion consentAcceptedAt").lean(),
    ]);
    return Response.json({
      privacy: {
        twoFactorEnabled: Boolean(dbUser?.twoFactorEnabled),
        isMinor: Boolean(dbUser?.isMinor),
        guardianEmail: dbUser?.guardianEmail ?? null,
        consentVersion: dbUser?.consentVersion ?? "DPDP-2026.1",
        consentAcceptedAt: dbUser?.consentAcceptedAt?.toISOString() ?? null,
      },
      consents: consents.map((c) => ({
        id: c._id.toString(),
        noticeVersion: c.noticeVersion,
        purposes: c.purposes,
        acceptedAt: c.acceptedAt.toISOString(),
        withdrawnAt: c.withdrawnAt?.toISOString() ?? null,
      })),
      deletions: deletions.map((d) => ({
        id: d._id.toString(),
        reason: d.reason,
        scope: d.scope,
        status: d.status,
        createdAt: d.createdAt.toISOString(),
        completedAt: d.completedAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    const body = (await request.json()) as Record<string, unknown>;
    await connectDatabase();

    if (body.action === "withdraw_consent") {
      const now = new Date();
      await ConsentRecord.updateMany({ userId: user.id, withdrawnAt: null }, { $set: { withdrawnAt: now } });
      await DeletionRequest.create({
        userId: new Types.ObjectId(user.id),
        email: user.email,
        reason: typeof body.reason === "string" && body.reason.trim().length >= 5 ? body.reason.trim() : "DPDP consent withdrawn by account holder.",
        scope: "anonymize",
        status: "pending",
      });
      await writeAudit({ id: user.id, email: user.email, role: user.role }, "consent.withdrawn", "consent_record", user.id);
      return Response.json({ withdrawn: true }, { status: 201 });
    }

    if (body.action === "setup_2fa") {
      const secret = generateTotpSecret();
      const enc = encryptText(secret);
      await User.updateOne(
        { _id: user.id },
        { $set: { twoFactorSecretEnc: `${enc.ciphertext}.${enc.iv}.${enc.authTag}`, twoFactorEnabled: false } },
      );
      const otpauthUrl = `otpauth://totp/CampusLostFound:${encodeURIComponent(user.email)}?secret=${secret}&issuer=CampusLostFound`;
      return Response.json({ secret, otpauthUrl });
    }

    if (body.action === "confirm_2fa") {
      const code = String(body.code ?? "").trim();
      const dbUser = await User.findById(user.id).select("+twoFactorSecretEnc");
      if (!dbUser?.twoFactorSecretEnc) throw new HttpError(400, "Initialize 2FA setup first.");
      const [c, iv, tag] = dbUser.twoFactorSecretEnc.split(".");
      const secret = decryptText(c, iv, tag);
      if (!verifyTotpCode(secret, code)) throw new HttpError(400, "Invalid 6-digit verification code.");
      await User.updateOne({ _id: user.id }, { $set: { twoFactorEnabled: true } });
      await writeAudit({ id: user.id, email: user.email, role: user.role }, "account.2fa_enabled", "user", user.id);
      return Response.json({ twoFactorEnabled: true });
    }

    if (body.action === "disable_2fa") {
      await User.updateOne({ _id: user.id }, { $set: { twoFactorEnabled: false, twoFactorSecretEnc: null } });
      await Session.deleteMany({ userId: user.id });
      await writeAudit({ id: user.id, email: user.email, role: user.role }, "account.2fa_disabled", "user", user.id);
      return Response.json({ twoFactorEnabled: false });
    }

    const parsed = deletionRequestSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "Provide a brief reason for your deletion or anonymisation request.");
    const reqDoc = await DeletionRequest.create({
      userId: new Types.ObjectId(user.id),
      email: user.email,
      reason: parsed.data.reason,
      scope: parsed.data.scope,
      status: "pending",
    });
    await writeAudit({ id: user.id, email: user.email, role: user.role }, "deletion.requested", "deletion_request", reqDoc._id.toString());
    return Response.json({ request: { id: reqDoc._id.toString(), status: reqDoc.status } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
