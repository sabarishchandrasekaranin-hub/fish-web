import { unmaskReasonSchema } from "@/lib/campus/validation";
import { requirePermission } from "@/lib/server/auth";
import { decryptText } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { ClaimPrivateDetails, ItemPrivateDetails } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const actor = await requirePermission("private:unmask");
    const parsed = unmaskReasonSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new HttpError(400, "Provide a valid reason (at least 8 characters) to view private verification details.");
    }
    await connectDatabase();

    let details: string[] = [];
    if (parsed.data.targetType === "item") {
      const priv = await ItemPrivateDetails.findOne({ itemId: parsed.data.targetId })
        .select("+encryptedFacts +iv +authTag")
        .lean();
      if (!priv) throw new HttpError(404, "No private details recorded for this item.");
      details = JSON.parse(decryptText(priv.encryptedFacts, priv.iv, priv.authTag)) as string[];
    } else {
      const priv = await ClaimPrivateDetails.findOne({ claimId: parsed.data.targetId })
        .select("+encryptedAnswers +iv +authTag")
        .lean();
      if (!priv) throw new HttpError(404, "No verification answers recorded for this claim.");
      details = JSON.parse(decryptText(priv.encryptedAnswers, priv.iv, priv.authTag)) as string[];
    }

    await writeAudit(
      { id: actor.id, email: actor.email, role: actor.role },
      "private_detail.unmasked",
      parsed.data.targetType,
      parsed.data.targetId,
      { count: details.length },
      parsed.data.reason,
    );

    return Response.json({
      unmasked: details,
      auditedAt: new Date().toISOString(),
    });
  } catch (error) {
    return jsonError(error);
  }
}
