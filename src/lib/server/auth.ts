import "server-only";

import { createHmac, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import type { Types } from "mongoose";
import type { SafeUser, UserRole } from "@/lib/campus/types";
import { hasPermission, normalizeRole, type Permission } from "@/lib/campus/permissions";
import { randomToken, sha256 } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { RetentionConfig, Session, User, type UserRecord } from "@/lib/server/models";
import { HttpError } from "@/lib/server/security";

const sessionCookieName = "campus_session";
const defaultSessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;

export function safeUser(
  user: Pick<UserRecord, "name" | "email" | "role" | "department" | "twoFactorEnabled" | "consentVersion"> & { _id: Types.ObjectId },
): SafeUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: normalizeRole(user.role),
    department: user.department ?? null,
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    consentVersion: user.consentVersion ?? "DPDP-2026.1",
  };
}

async function resolveSessionIdleMs(): Promise<number> {
  const cfg = await RetentionConfig.findOne({ key: "default" }).select("sessionTimeoutMinutes").lean();
  const minutes = cfg?.sessionTimeoutMinutes ?? 480;
  return Math.max(15, minutes) * 60 * 1000;
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!token) return null;
  await connectDatabase();
  const now = new Date();
  const session = await Session.findOne({ tokenHash: sha256(token), expiresAt: { $gt: now } }).lean();
  if (!session) return null;

  const idleLimitMs = await resolveSessionIdleMs();
  const lastActive = session.lastActivityAt ?? session.createdAt;
  if (now.getTime() - lastActive.getTime() > idleLimitMs) {
    await Session.deleteOne({ _id: session._id });
    return null;
  }

  const user = await User.findById(session.userId)
    .select("name email role department twoFactorEnabled consentVersion disabledAt")
    .lean();
  if (!user || user.disabledAt) return null;

  if (now.getTime() - lastActive.getTime() > 60_000) {
    void Session.updateOne({ _id: session._id }, { $set: { lastActivityAt: now } });
  }
  return safeUser(user);
}

export async function requireUser(): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in to continue.");
  return user;
}

export async function requireRoles(roles: readonly UserRole[]): Promise<SafeUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) throw new HttpError(403, "You are not allowed to perform this action.");
  return user;
}

export async function requirePermission(permission: Permission): Promise<SafeUser> {
  const user = await requireUser();
  if (!hasPermission(user.role, permission)) {
    throw new HttpError(403, "Your account role does not permit this action.");
  }
  return user;
}

async function shouldUseSecureCookie(): Promise<boolean> {
  if (process.env.FORCE_HTTPS_COOKIES === "1") return true;
  const h = await headers();
  return h.get("x-forwarded-proto") === "https";
}

export async function createSessionResponse(
  user: Pick<UserRecord, "name" | "email" | "role" | "department" | "twoFactorEnabled" | "consentVersion"> & { _id: Types.ObjectId },
  status = 200,
) {
  await connectDatabase();
  const token = randomToken();
  const now = new Date();
  await Session.create({
    userId: user._id,
    tokenHash: sha256(token),
    expiresAt: new Date(now.getTime() + defaultSessionLifetimeMs),
    lastActivityAt: now,
  });
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });

  const response = NextResponse.json({ user: safeUser(user) }, { status });
  response.cookies.set(sessionCookieName, token, {
    httpOnly: true,
    secure: await shouldUseSecureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(defaultSessionLifetimeMs / 1000),
  });
  return response;
}

export async function destroySessionResponse() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (token) {
    await connectDatabase();
    await Session.deleteOne({ tokenHash: sha256(token) });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookieName, "", {
    httpOnly: true,
    secure: await shouldUseSecureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

// RFC 6238 TOTP helpers (zero external dependencies)
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(): string {
  const bytes = randomBytes(20);
  let output = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  let buffer = 0;
  let bits = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const val = BASE32_ALPHABET.indexOf(ch);
    if (val < 0) continue;
    buffer = (buffer << 5) | val;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function verifyTotpCode(secretBase32: string, code: string, windowSteps = 1): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const key = decodeBase32(secretBase32);
  const currentStep = Math.floor(Date.now() / 30_000);
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(currentStep + delta));
    const hmac = createHmac("sha1", key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const otp = String(bin % 1_000_000).padStart(6, "0");
    if (otp === code) return true;
  }
  return false;
}
