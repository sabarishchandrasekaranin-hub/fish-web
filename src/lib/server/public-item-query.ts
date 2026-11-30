import "server-only";
import { getCategoryAliases } from "@/lib/campus/categories";

const OPEN_PUBLIC_STATUSES = ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "lost", "found"];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildPublicItemQuery(filters: URLSearchParams): Record<string, unknown> {
  const query: Record<string, unknown> = {};

  const statusParam = filters.get("status");
  if (statusParam === "all") {
    query.status = { $in: [...OPEN_PUBLIC_STATUSES, "ready_for_pickup", "collected"] };
  } else if (statusParam === "collected") {
    query.status = { $in: ["collected", "returned"] };
  } else if (statusParam) {
    query.status = statusParam.slice(0, 40);
  } else {
    query.status = { $in: OPEN_PUBLIC_STATUSES };
    query.approvedClaimId = null;
  }

  const kind = filters.get("kind");
  if (kind === "lost" || kind === "found") query.kind = kind;

  const category = filters.get("category");
  if (category) {
    const aliases = getCategoryAliases(category.slice(0, 60));
    query.category = aliases.length > 1 ? { $in: aliases } : aliases[0];
  }

  const location = filters.get("location") ?? filters.get("building");
  if (location) {
    const loc = location.slice(0, 100);
    query.$or = [{ building: loc }, { location: loc }];
  }

  const from = filters.get("from");
  const to = filters.get("to");
  if (from || to) {
    const occurredAt: Record<string, Date> = {};
    if (from && Number.isFinite(Date.parse(from))) occurredAt.$gte = new Date(from);
    if (to && Number.isFinite(Date.parse(to))) occurredAt.$lte = new Date(to);
    if (Object.keys(occurredAt).length) query.occurredAt = occurredAt;
  }

  const search = (filters.get("q") ?? "").trim().slice(0, 80);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    const searchCond = [{ title: rx }, { description: rx }, { brand: rx }, { color: rx }, { referenceCode: rx }, { spot: rx }, { building: rx }];
    if (query.$or) {
      query.$and = [{ $or: query.$or as Record<string, unknown>[] }, { $or: searchCond }];
      delete query.$or;
    } else {
      query.$or = searchCond;
    }
  }
  return query;
}
