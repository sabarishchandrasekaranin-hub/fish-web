import { Types } from "mongoose";
import { verificationAnswerSchema } from "@/lib/campus/validation";
import { requireUser } from "@/lib/server/auth";
import { decryptText, encryptText } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { Claim, ClaimPrivateDetails, ItemPrivateDetails, Notification } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError } from "@/lib/server/security";

function answerScore(expected: string[], answers: string[]): number {
  const expectedSets = expected.map((value) => new Set(value.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [])).filter((set) => set.size > 0);
  const answerSets = answers.map((value) => new Set(value.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [])).filter((set) => set.size > 0);
  if (!expectedSets.length || !answerSets.length) return 0;
  return Math.round(Math.max(...expectedSets.map((fact) => Math.max(...answerSets.map((answer) => [...fact].filter((token) => answer.has(token)).length / fact.size)))) * 100);
}

export async function POST(request: Request, { params }: { params: Promise<{ claimId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    await enforceRateLimit("claim-verification", user.id, 5, 60 * 60 * 1000);
    const { claimId } = await params;
    if (!Types.ObjectId.isValid(claimId)) throw new HttpError(404, "Claim not found.");
    const parsed = verificationAnswerSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Add one or more details only the owner would know.");
    await connectDatabase();
    const claim = await Claim.findOne({ _id: claimId, claimantId: user.id, status: "verification_required" }).select("+verificationScore");
    if (!claim) throw new HttpError(404, "This claim is not accepting more verification details.");
    const privateDetails = await ItemPrivateDetails.findOne({ itemId: claim.itemId }).select("+encryptedFacts +iv +authTag").lean();
    const expected = privateDetails ? JSON.parse(decryptText(privateDetails.encryptedFacts, privateDetails.iv, privateDetails.authTag)) as string[] : [];
    const answers = encryptText(JSON.stringify(parsed.data.answers));
    await ClaimPrivateDetails.findOneAndUpdate(
      { claimId: claim._id },
      { $set: { encryptedAnswers: answers.ciphertext, iv: answers.iv, authTag: answers.authTag } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    await Claim.updateOne({ _id: claim._id, claimantId: user.id, status: "verification_required" }, {
      $set: { verificationScore: answerScore(expected, parsed.data.answers), status: "under_review" },
    });
    await Notification.create({ userId: user.id, kind: "verification_received", message: "Your additional details were sent to campus staff for review.", href: "/claims" });
    return Response.json({ status: "under_review" });
  } catch (error) {
    return jsonError(error);
  }
}
