import { z } from "zod";
import { connectDatabase } from "@/lib/server/db";
import { sendCampusMail } from "@/lib/server/mailer";
import { Claim, Item, TrackSubscription } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, requestIdentity } from "@/lib/server/security";
import { toPublicItem } from "@/lib/server/items";

const subscribeSchema = z.object({
  email: z.string().trim().email().max(254),
});

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const clean = code.trim().toUpperCase();
    if (!/^(LF|CLM)-\d{4}-[A-Z0-9]{4,8}$/.test(clean)) {
      throw new HttpError(400, "Enter a valid reference code (for example, LF-2026-10421).");
    }
    await connectDatabase();

    if (clean.startsWith("LF-")) {
      const item = await Item.findOne({ referenceCode: clean }).lean();
      if (!item) throw new HttpError(404, "No report matched that reference code.");
      return Response.json({
        type: "item",
        referenceCode: item.referenceCode,
        item: toPublicItem(item),
        updatedAt: item.updatedAt.toISOString(),
        custodyLocation: item.custodyLocation ?? item.location,
        returnedAt: item.returnedAt ? item.returnedAt.toISOString() : null,
      });
    }

    const claim = await Claim.findOne({ referenceCode: clean }).lean();
    if (!claim) throw new HttpError(404, "No claim matched that reference code.");
    const item = await Item.findById(claim.itemId).lean();
    return Response.json({
      type: "claim",
      referenceCode: claim.referenceCode,
      claimStatus: claim.status,
      createdAt: claim.createdAt.toISOString(),
      updatedAt: claim.updatedAt.toISOString(),
      item: item ? toPublicItem(item) : null,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    await enforceSameOrigin(request);
    const identity = await requestIdentity();
    await enforceRateLimit("track-sub", identity, 15, 60 * 60 * 1000);
    const { code } = await params;
    const clean = code.trim().toUpperCase();
    const parsed = subscribeSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Enter a valid email address for status updates.");
    await connectDatabase();
    const exists = (await Item.exists({ referenceCode: clean })) || (await Claim.exists({ referenceCode: clean }));
    if (!exists) throw new HttpError(404, "Reference code not found.");

    await TrackSubscription.updateOne(
      { referenceCode: clean, email: parsed.data.email.toLowerCase() },
      { $set: { active: true } },
      { upsert: true },
    );

    await sendCampusMail({
      to: parsed.data.email.toLowerCase(),
      subject: `Status updates enabled for ${clean}`,
      text: `You will receive status updates for Campus Lost & Found reference ${clean}.`,
      category: "status_update",
    });

    return Response.json({ subscribed: true, referenceCode: clean, email: parsed.data.email.toLowerCase() }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
