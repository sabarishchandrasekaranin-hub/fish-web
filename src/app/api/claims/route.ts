import { Types } from "mongoose";
import { claimSchema } from "@/lib/campus/validation";
import { requireUser } from "@/lib/server/auth";
import { decryptText, encryptText } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { generateReferenceCode } from "@/lib/server/items";
import { Claim, ClaimPrivateDetails, Handover, Item, ItemPrivateDetails } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

function normalizedWords(value: string): Set<string> {
  return new Set(value.toLocaleLowerCase().match(/[a-z0-9]{2,}/g) ?? []);
}

function scoreAnswers(expected: string[], answers: string[]): number {
  const facts = expected.map(normalizedWords).filter((fact) => fact.size > 0);
  const guesses = answers.map(normalizedWords).filter((answer) => answer.size > 0);
  if (!facts.length || !guesses.length) return 0;
  const bestMatches = facts.map((fact) =>
    Math.max(
      ...guesses.map((guess) => {
        const overlap = [...fact].filter((token) => guess.has(token)).length;
        return overlap / fact.size;
      }),
    ),
  );
  return Math.round(Math.max(...bestMatches) * 100);
}

export async function GET() {
  try {
    const user = await requireUser();
    await connectDatabase();
    const claims = await Claim.find({ claimantId: user.id })
      .select("referenceCode itemId status reviewNote reviewedAt createdAt updatedAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const [items, handovers] = await Promise.all([
      Item.find({ _id: { $in: claims.map((claim) => claim.itemId) } }).lean(),
      Handover.find({ claimId: { $in: claims.map((claim) => claim._id) }, claimantId: user.id, status: "scheduled" })
        .select("claimId scheduledAt custodyLocation claimantAcknowledgedAt qrToken")
        .lean(),
    ]);
    const itemMap = new Map(
      items.map((item) => [
        item._id.toString(),
        { id: item._id.toString(), referenceCode: item.referenceCode, title: item.title, category: item.category, location: item.location },
      ]),
    );
    const handoverMap = new Map(
      handovers.map((handover) => [
        handover.claimId.toString(),
        {
          id: handover._id.toString(),
          scheduledAt: handover.scheduledAt.toISOString(),
          custodyLocation: handover.custodyLocation,
          acknowledged: handover.claimantAcknowledgedAt !== null,
          qrToken: handover.qrToken,
        },
      ]),
    );
    return Response.json({
      claims: claims.map((claim) => ({
        id: claim._id.toString(),
        referenceCode: claim.referenceCode,
        status: claim.status,
        reviewNote: claim.reviewNote,
        createdAt: claim.createdAt.toISOString(),
        item: itemMap.get(claim.itemId.toString()) ?? null,
        handover: handoverMap.get(claim._id.toString()) ?? null,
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
    await enforceRateLimit("claim", user.id, 15, 60 * 60 * 1000);
    const parsed = claimSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Add a few details only the rightful owner would know.");
    await connectDatabase();

    const item = await Item.findOne({
      _id: parsed.data.itemId,
      kind: "found",
      status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "found"] },
      approvedClaimId: null,
    });
    if (!item) throw new HttpError(404, "This found item is no longer accepting claims.");

    const claimantId = new Types.ObjectId(user.id);
    const openClaim = await Claim.exists({
      itemId: item._id,
      claimantId,
      status: { $in: ["submitted", "under_review", "verification_required", "approved", "handover_scheduled"] },
    });
    if (openClaim) throw new HttpError(409, "You already have an open claim for this item.");

    const privateDetails = await ItemPrivateDetails.findOne({ itemId: item._id }).select("+encryptedFacts +iv +authTag").lean();
    const expected: string[] = privateDetails
      ? (JSON.parse(decryptText(privateDetails.encryptedFacts, privateDetails.iv, privateDetails.authTag)) as string[])
      : [];
    const verificationScore = scoreAnswers(expected, parsed.data.answers);

    const claim = await Claim.create({
      referenceCode: generateReferenceCode("CLM"),
      itemId: item._id,
      claimantId,
      status: "submitted",
      verificationScore,
      slaDueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    const privateAnswers = encryptText(JSON.stringify(parsed.data.answers));
    await ClaimPrivateDetails.create({
      claimId: claim._id,
      encryptedAnswers: privateAnswers.ciphertext,
      iv: privateAnswers.iv,
      authTag: privateAnswers.authTag,
    });

    if (["reported", "listed", "match_suggested", "found"].includes(item.status)) {
      await Item.updateOne({ _id: item._id }, { $set: { status: "claim_submitted" } });
    }

    await writeAudit({ id: user.id, email: user.email, role: user.role }, "claim.submitted", "claim", claim._id.toString(), {
      itemId: item._id.toString(),
      referenceCode: claim.referenceCode,
    });
    return Response.json(
      { claim: { id: claim._id.toString(), referenceCode: claim.referenceCode, status: claim.status, createdAt: claim.createdAt.toISOString() } },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
