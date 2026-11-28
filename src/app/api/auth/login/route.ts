import { loginSchema } from "@/lib/campus/validation";
import { createSessionResponse, verifyTotpCode } from "@/lib/server/auth";
import { decryptText, verifyPassword } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, requestIdentity, writeAudit } from "@/lib/server/security";

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const identity = await requestIdentity();
    await enforceRateLimit("login", identity, 30, 15 * 60 * 1000);
    const parsed = loginSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Enter a valid email and password.");
    await connectDatabase();
    const user = await User.findOne({ email: parsed.data.email.toLowerCase() }).select("+passwordHash +twoFactorSecretEnc");
    if (!user || user.disabledAt || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      throw new HttpError(401, "Email or password is incorrect.");
    }

    if (user.twoFactorEnabled && user.twoFactorSecretEnc) {
      const code = parsed.data.totpCode?.trim() ?? "";
      if (!code) {
        return Response.json({ requires2FA: true, message: "Enter the 6-digit authenticator code." }, { status: 200 });
      }
      const [ciphertext, iv, authTag] = user.twoFactorSecretEnc.split(".");
      const secret = decryptText(ciphertext, iv, authTag);
      if (!verifyTotpCode(secret, code)) {
        throw new HttpError(401, "Invalid 2FA authenticator code.");
      }
    }

    await writeAudit(
      { id: user._id.toString(), email: user.email, role: user.role },
      "account.signed_in",
      "user",
      user._id.toString(),
    );
    return await createSessionResponse(user);
  } catch (error) {
    return jsonError(error);
  }
}
