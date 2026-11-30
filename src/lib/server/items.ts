import "server-only";

import { randomInt } from "node:crypto";
import { Types } from "mongoose";
import { extractSubTypeFromTags, getCategoryMeta, normalizeCategoryName } from "@/lib/campus/categories";
import type { ItemWorkflowStatus, MatchView, PublicItem } from "@/lib/campus/types";
import { isItemOpenForPublicBoard } from "@/lib/campus/workflow";
import { Item, MatchSuggestion, Notification, SavedAlert, type ItemRecord } from "@/lib/server/models";
import { sendCampusMail } from "@/lib/server/mailer";

export function generateReferenceCode(prefix: "LF" | "CLM" | "HLP" = "LF"): string {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(randomInt(10000, 99999))}`;
}

function normalizeStatusValue(status: string): ItemWorkflowStatus {
  switch (status) {
    case "lost":
    case "found":
      return "listed";
    case "returned":
      return "collected";
    case "archived":
      return "disposed";
    default:
      return status as ItemWorkflowStatus;
  }
}

export function toPublicItem(item: ItemRecord & { _id: Types.ObjectId }): PublicItem {
  const canonicalCategory = normalizeCategoryName(item.category);
  const meta = getCategoryMeta(canonicalCategory);
  const status = normalizeStatusValue(item.status);
  const rawTags = Array.isArray(item.tags) ? item.tags : [];
  const subType = extractSubTypeFromTags(rawTags);
  const tags = rawTags.filter((tag) => !tag.startsWith("subtype:"));
  return {
    id: item._id.toString(),
    referenceCode: item.referenceCode || `LF-2026-${item._id.toString().slice(-5).toUpperCase()}`,
    title: item.title,
    category: canonicalCategory,
    subType,
    kind: item.kind,
    status,
    brand: item.brand ?? null,
    color: item.color ?? null,
    tags,
    location: item.location,
    building: item.building || item.location,
    spot: item.spot ?? null,
    occurredAt: item.occurredAt.toISOString(),
    approximateTime: item.approximateTime ?? null,
    description: item.description,
    condition: item.condition ?? null,
    finderMode: item.finderMode ?? null,
    imageUrl: item.imageId ? `/api/images/${encodeURIComponent(item.imageId)}` : null,
    illustrationUrl: meta.illustrationUrl,
    createdAt: item.createdAt.toISOString(),
  };
}

function words(value: string): Set<string> {
  return new Set(value.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []);
}

export function textSimilarity(left: string, right: string): number {
  const a = words(left);
  const b = words(right);
  if (!a.size || !b.size) return 0;
  const shared = [...a].filter((token) => b.has(token)).length;
  return shared / new Set([...a, ...b]).size;
}

export function scoreItemPair(item: Pick<ItemRecord, "title" | "description" | "category" | "location" | "building" | "occurredAt" | "approximateTime" | "brand" | "color">, candidate: Pick<ItemRecord, "title" | "description" | "category" | "location" | "building" | "occurredAt" | "approximateTime" | "brand" | "color">): { score: number; reasons: string[] } {
  const text = textSimilarity(
    `${item.title} ${item.description} ${item.brand ?? ""} ${item.color ?? ""}`,
    `${candidate.title} ${candidate.description} ${candidate.brand ?? ""} ${candidate.color ?? ""}`,
  );
  const dateDays = Math.abs(item.occurredAt.getTime() - candidate.occurredAt.getTime()) / 86_400_000;
  const dateScore = Math.max(0, 1 - dateDays / 30);
  const timeScore = item.approximateTime && candidate.approximateTime ? Number(item.approximateTime === candidate.approximateTime) : 0;
  const categoryScore = Number(item.category === candidate.category);
  const locationScore = Number((item.building || item.location) === (candidate.building || candidate.location));
  const brandBonus = item.brand && candidate.brand && item.brand.toLowerCase() === candidate.brand.toLowerCase() ? 0.08 : 0;
  const score = Math.min(
    100,
    Math.round((text * 0.4 + categoryScore * 0.2 + locationScore * 0.14 + dateScore * 0.18 + timeScore * 0.04 + brandBonus) * 100),
  );
  const reasons: string[] = [];
  if (categoryScore) reasons.push("Same category");
  if (locationScore) reasons.push("Same campus building");
  if (dateDays <= 3) reasons.push("Reported within 3 days");
  if (text >= 0.18) reasons.push("Matching descriptors & keywords");
  if (brandBonus > 0) reasons.push("Matching brand");
  if (timeScore) reasons.push("Similar time of day");
  return { score, reasons };
}

function searchMatchKeywords(title: string, baseQuery: Record<string, unknown>) {
  const terms = [...words(title)].filter((word) => word.length >= 3).slice(0, 8);
  if (!terms.length) return Promise.resolve([]);
  const keywords = terms.map((term) => new RegExp(term, "i"));
  return Item.find({
    ...baseQuery,
    $or: keywords.flatMap((keyword) => [
      { title: keyword },
      { description: keyword },
      { brand: keyword },
      { color: keyword },
      { spot: keyword },
    ]),
  }).sort({ occurredAt: -1 }).limit(40).lean();
}

export async function createMatchSuggestions(item: ItemRecord & { _id: Types.ObjectId }): Promise<number> {
  const baseQuery = {
    _id: { $ne: item._id },
    kind: item.kind === "lost" ? "found" : "lost",
    status: { $in: ["reported", "listed", "match_suggested", "lost", "found"] },
    occurredAt: {
      $gte: new Date(item.occurredAt.getTime() - 30 * 86_400_000),
      $lte: new Date(item.occurredAt.getTime() + 30 * 86_400_000),
    },
  } as const;
  const [categoryCandidates, textCandidates] = await Promise.all([
    Item.find({ ...baseQuery, category: item.category }).limit(40).lean(),
    searchMatchKeywords(item.title, baseQuery),
  ]);
  const candidates = [...new Map([...categoryCandidates, ...textCandidates].map((candidate) => [candidate._id.toString(), candidate])).values()];

  let createdCount = 0;
  for (const candidate of candidates) {
    const result = scoreItemPair(item, candidate);
    if (result.score < 24) continue;
    createdCount += 1;
    const [firstId, secondId] = [item._id, candidate._id].sort((a, b) => a.toString().localeCompare(b.toString()));
    await MatchSuggestion.findOneAndUpdate(
      { itemId: firstId, matchItemId: secondId },
      { $setOnInsert: { itemId: firstId, matchItemId: secondId, score: result.score, reasons: result.reasons, state: "suggested" } },
      { upsert: true, new: true },
    ).lean();
    await Notification.updateOne(
      { userId: item.createdBy, kind: "possible_match", href: `/items/${candidate._id.toString()}` },
      {
        $setOnInsert: {
          userId: item.createdBy,
          kind: "possible_match",
          message: `A possible match was found for “${item.title}”. Similar details are suggestions only; staff verify ownership.`,
          href: `/items/${candidate._id.toString()}`,
        },
      },
      { upsert: true },
    );
  }

  // Trigger saved search alerts matching this report
  const alerts = await SavedAlert.find({ active: true }).limit(200).lean();
  for (const alert of alerts) {
    if (alert.kind && alert.kind !== item.kind) continue;
    if (alert.category && alert.category !== item.category) continue;
    if (alert.building && alert.building !== (item.building || item.location)) continue;
    if (alert.query && !`${item.title} ${item.description} ${item.brand ?? ""}`.toLowerCase().includes(alert.query.toLowerCase())) {
      continue;
    }
    await Notification.create({
      userId: alert.userId,
      kind: "saved_alert",
      message: `Saved alert match: “${item.title}” (${item.kind}) at ${item.building || item.location}.`,
      href: `/items/${item._id.toString()}`,
    });
    void SavedAlert.updateOne({ _id: alert._id }, { $set: { lastTriggeredAt: new Date() } });
    void sendCampusMail({
      to: alert.email,
      subject: `Fish Web Alert: ${item.title}`,
      text: `A ${item.kind} report matching your saved search was just posted: ${item.title} at ${item.building || item.location} (${item.referenceCode}).`,
      category: "alert",
    });
  }

  return createdCount;
}

export async function getMatchViewsForItemIds(itemIds: Types.ObjectId[]): Promise<MatchView[]> {
  if (!itemIds.length) return [];
  const suggestions = await MatchSuggestion.find({
    state: { $in: ["suggested", "reviewed", "linked"] },
    $or: [{ itemId: { $in: itemIds } }, { matchItemId: { $in: itemIds } }],
  })
    .sort({ score: -1, createdAt: -1 })
    .limit(60)
    .lean();
  const otherIds = suggestions.map((suggestion) =>
    itemIds.some((id) => id.equals(suggestion.itemId)) ? suggestion.matchItemId : suggestion.itemId,
  );
  const items = await Item.find({ _id: { $in: otherIds } }).lean();
  const itemMap = new Map(items.map((item) => [item._id.toString(), item]));
  return suggestions.flatMap((suggestion) => {
    const item = itemMap.get(
      itemIds.some((id) => id.equals(suggestion.itemId)) ? suggestion.matchItemId.toString() : suggestion.itemId.toString(),
    );
    if (!item || !isItemOpenForPublicBoard(normalizeStatusValue(item.status))) return [];
    return [
      {
        id: suggestion._id.toString(),
        item: toPublicItem(item),
        score: suggestion.score,
        reasons: suggestion.reasons,
        state: suggestion.state,
        createdAt: suggestion.createdAt.toISOString(),
      },
    ];
  });
}
