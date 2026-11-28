import "server-only";

import { headers } from "next/headers";
import { Types } from "mongoose";
import { sha256 } from "@/lib/server/crypto";
import { connectDatabase, DatabaseUnavailableError } from "@/lib/server/db";
import { AuditEntry, RateLimitBucket, type AuditRecord } from "@/lib/server/models";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export function jsonError(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof DatabaseUnavailableError) {
    return Response.json({ error: error.message }, { status: 503 });
  }
  console.error("Campus API request failed", error instanceof Error ? error.name : "unknown error");
  if (process.env.NODE_ENV !== "production" || process.env.CAMPUS_TEST_VERBOSE_ERRORS === "1") {
    console.error("Campus API request failed", error);
  }
  return Response.json({ error: "The request could not be completed." }, { status: 500 });
}

export async function enforceSameOrigin(request: Request): Promise<void> {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new HttpError(403, "Request origin is not allowed.");
  }
  const reqOrigin = new URL(request.url).origin;
  const hostHeader = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
    || request.headers.get("host")?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const expectedProto = forwardedProto || new URL(request.url).protocol.replace(":", "");
  const headerOrigin = hostHeader ? `${expectedProto}://${hostHeader}` : null;
  const isLoopbackEquiv =
    Boolean(hostHeader) &&
    originUrl.port === (hostHeader?.split(":")[1] ?? "") &&
    ["localhost", "127.0.0.1"].includes(originUrl.hostname) &&
    ["localhost", "127.0.0.1"].includes((hostHeader ?? "").split(":")[0]);
  if (origin === reqOrigin || (headerOrigin && origin === headerOrigin) || isLoopbackEquiv) return;
  throw new HttpError(403, "Request origin is not allowed.");
}

export async function enforceRateLimit(
  namespace: string,
  identity: string,
  limit: number,
  windowMs: number,
): Promise<void> {
  await connectDatabase();
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);
  const bucketKey = sha256(`${namespace}:${identity}`);
  const bucket = await RateLimitBucket.findOneAndUpdate(
    { bucketKey, resetAt: { $gt: now } },
    { $inc: { count: 1 } },
    { new: true },
  ).lean();

  if (bucket) {
    if (bucket.count > limit) throw new HttpError(429, "Too many requests. Please try again shortly.");
    return;
  }

  try {
    await RateLimitBucket.updateOne({ bucketKey }, { $set: { count: 1, resetAt } }, { upsert: true });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      await enforceRateLimit(namespace, identity, limit, windowMs);
      return;
    }
    throw error;
  }
}

export async function requestIdentity(): Promise<string> {
  const requestHeaders = await headers();
  return requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim()
    || requestHeaders.get("x-real-ip")
    || "local";
}

interface ActorMeta {
  id?: string;
  email?: string;
  role?: string;
}

function isActorMeta(value: Types.ObjectId | ActorMeta | null): value is ActorMeta {
  return value !== null && typeof value === "object" && "id" in value && !("_bsontype" in value);
}

export async function writeAudit(
  actor: Types.ObjectId | ActorMeta | null,
  action: string,
  targetType: string,
  targetId: string | null,
  metadata: AuditRecord["metadata"] = {},
  reason: string | null = null,
): Promise<void> {
  const meta = isActorMeta(actor) ? actor : null;
  const actorId: Types.ObjectId | null = meta
    ? (meta.id && Types.ObjectId.isValid(meta.id) ? new Types.ObjectId(meta.id) : null)
    : actor instanceof Types.ObjectId
      ? actor
      : null;
  await AuditEntry.create({
    actorId,
    actorEmail: meta?.email ?? null,
    actorRole: meta?.role ?? null,
    action,
    targetType,
    targetId,
    reason,
    metadata,
  });
}
