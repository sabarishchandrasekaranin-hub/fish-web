import { Types } from "mongoose";
import { normalizeCategoryName } from "@/lib/campus/categories";
import { itemReportSchema } from "@/lib/campus/validation";
import { requireUser } from "@/lib/server/auth";
import { encryptText } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { createMatchSuggestions, generateReferenceCode, toPublicItem } from "@/lib/server/items";
import { CampusLocation, Category, CustodyRecordModel, Item, ItemPrivateDetails } from "@/lib/server/models";
import { buildPublicItemQuery } from "@/lib/server/public-item-query";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";
import { discardPublicImage, storePublicImage } from "@/lib/server/uploads";

export async function GET(request: Request) {
  try {
    await connectDatabase();
    const url = new URL(request.url);
    const page = Math.max(1, Math.min(1000, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1));
    const limit = Math.max(1, Math.min(48, Number.parseInt(url.searchParams.get("limit") ?? "12", 10) || 12));
    const query = buildPublicItemQuery(url.searchParams);

    const sort = url.searchParams.get("sort") === "oldest" ? { occurredAt: 1 as const, createdAt: 1 as const } : { occurredAt: -1 as const, createdAt: -1 as const };
    const [items, total] = await Promise.all([
      Item.find(query).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
      Item.countDocuments(query),
    ]);

    return Response.json({
      items: items.map(toPublicItem),
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      total,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  let imageId: string | null = null;
  let reportCreated = false;
  let createdItemId: Types.ObjectId | null = null;
  try {
    await enforceSameOrigin(request);
    const user = await requireUser();
    await enforceRateLimit("item-report", user.id, 20, 60 * 60 * 1000);
    if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
      throw new HttpError(415, "Submit the report as a form with an optional image.");
    }
    const form = await request.formData();
    if (form.has("consentAccepted") && form.get("consentAccepted") !== "true") {
      throw new HttpError(400, "Accept the privacy and custody notice to file your report.");
    }
    let privateDetails: unknown = [];
    const privateDetailsValue = form.get("privateDetails");
    if (typeof privateDetailsValue === "string" && privateDetailsValue.trim()) {
      try {
        privateDetails = JSON.parse(privateDetailsValue) as unknown;
      } catch {
        throw new HttpError(400, "Private identifying details must be valid form data.");
      }
    }

    let tags: string[] = [];
    const tagsValue = form.get("tags");
    if (typeof tagsValue === "string" && tagsValue.trim()) {
      try {
        const parsedTags = JSON.parse(tagsValue) as unknown;
        tags = Array.isArray(parsedTags) ? parsedTags.map((entry) => String(entry).trim()).filter(Boolean) : [];
      } catch {
        tags = tagsValue.split(",").map((t) => t.trim()).filter(Boolean);
      }
    }
    const subTypeValue = String(form.get("subType") ?? "").trim().slice(0, 28);
    if (subTypeValue) {
      tags = [`subtype:${subTypeValue}`.slice(0, 24), ...tags.filter((t) => !t.startsWith("subtype:"))];
    }
    tags = tags.slice(0, 8);

    const rawLocation = String(form.get("building") || form.get("location") || "").trim();
    const rawCategory = normalizeCategoryName(String(form.get("category") ?? ""));
    const finderModeRaw = form.get("finderMode");
    const parsed = itemReportSchema.safeParse({
      title: form.get("title"),
      category: rawCategory,
      kind: form.get("kind"),
      brand: form.get("brand") ?? "",
      color: form.get("color") ?? "",
      tags,
      description: form.get("description"),
      occurredAt: form.get("occurredAt"),
      approximateTime: form.get("approximateTime") ?? "",
      location: rawLocation,
      building: rawLocation,
      spot: form.get("spot") ?? "",
      condition: form.get("condition") ?? "",
      finderMode: typeof finderModeRaw === "string" && finderModeRaw ? finderModeRaw : undefined,
      custodyLocation: form.get("custodyLocation") ?? "",
      privateDetails,
    });
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || "Check the required item details and try again.");

    await connectDatabase();
    if (!await Category.exists({ name: parsed.data.category, active: true })) {
      await Category.updateOne({ name: parsed.data.category }, { $setOnInsert: { active: true } }, { upsert: true }).catch(() => undefined);
    }
    if (!await Category.exists({ name: parsed.data.category, active: true })) throw new HttpError(400, "Choose an active item category.");
    if (!await CampusLocation.exists({ name: parsed.data.location, active: true })) throw new HttpError(400, "Choose an active campus location.");

    const ownerId = new Types.ObjectId(user.id);
    const image = form.get("image");
    if (image instanceof File && image.size > 0) imageId = await storePublicImage(image, ownerId);

    const referenceCode = generateReferenceCode("LF");
    const report = await Item.create({
      referenceCode,
      title: parsed.data.title,
      category: parsed.data.category,
      kind: parsed.data.kind,
      status: "listed",
      brand: parsed.data.brand || null,
      color: parsed.data.color || null,
      tags: parsed.data.tags,
      location: parsed.data.location,
      building: parsed.data.building || parsed.data.location,
      spot: parsed.data.spot || null,
      occurredAt: parsed.data.occurredAt,
      approximateTime: parsed.data.approximateTime || null,
      description: parsed.data.description,
      condition: parsed.data.condition || null,
      finderMode: parsed.data.kind === "found" ? (parsed.data.finderMode ?? "handed_desk") : null,
      imageId,
      createdBy: ownerId,
      approvedClaimId: null,
      custodyLocation: parsed.data.kind === "found" ? (parsed.data.custodyLocation || parsed.data.location) : null,
      slaDueAt: new Date(Date.now() + 7 * 86_400_000),
      returnedAt: null,
    });
    createdItemId = report._id;

    const privatePayload = encryptText(JSON.stringify(parsed.data.privateDetails));
    await ItemPrivateDetails.create({ itemId: report._id, encryptedFacts: privatePayload.ciphertext, iv: privatePayload.iv, authTag: privatePayload.authTag });

    if (report.kind === "found") {
      await CustodyRecordModel.create({
        itemId: report._id,
        action: "received",
        location: report.custodyLocation ?? report.location,
        actorId: ownerId,
        handoverId: null,
        note: `Found report logged (${report.finderMode ?? "handed_desk"}).`,
      });
    }

    await writeAudit({ id: user.id, email: user.email, role: user.role }, "item.reported", "item", report._id.toString(), {
      kind: report.kind,
      category: report.category,
      referenceCode,
    });
    reportCreated = true;

    let matchingAvailable = true;
    let possibleMatchCount = 0;
    try {
      possibleMatchCount = await createMatchSuggestions(report.toObject());
      if (possibleMatchCount > 0) {
        await Item.updateOne({ _id: report._id }, { $set: { status: "match_suggested" } });
        report.status = "match_suggested";
      }
    } catch (error) {
      matchingAvailable = false;
      console.error("Campus matching service failed", error instanceof Error ? error.name : "unknown error");
    }

    return Response.json({ item: toPublicItem(report.toObject()), matchingAvailable, possibleMatchCount }, { status: 201 });
  } catch (error) {
    if (!reportCreated && createdItemId) {
      await Promise.all([
        Item.deleteOne({ _id: createdItemId }),
        ItemPrivateDetails.deleteOne({ itemId: createdItemId }),
        CustodyRecordModel.deleteMany({ itemId: createdItemId }),
      ]).catch(() => undefined);
    }
    if (imageId && !reportCreated) await discardPublicImage(imageId).catch(() => undefined);
    return jsonError(error);
  }
}
