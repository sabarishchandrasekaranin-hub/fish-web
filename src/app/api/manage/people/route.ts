import { Types } from "mongoose";
import { userRoles } from "@/lib/campus/types";
import { inviteUserSchema } from "@/lib/campus/validation";
import { requirePermission } from "@/lib/server/auth";
import { hashPassword, randomToken } from "@/lib/server/crypto";
import { connectDatabase } from "@/lib/server/db";
import { sendCampusMail } from "@/lib/server/mailer";
import { AuditEntry, Claim, ConsentRecord, Item, Session, User } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("people:read");
    await connectDatabase();
    const url = new URL(request.url);
    const targetUserId = url.searchParams.get("userId");

    if (targetUserId) {
      if (!Types.ObjectId.isValid(targetUserId)) throw new HttpError(400, "Invalid user identifier.");
      await requirePermission("people:export");
      const [userDoc, items, claims, consents, audit] = await Promise.all([
        User.findById(targetUserId).lean(),
        Item.find({ createdBy: targetUserId }).sort({ createdAt: -1 }).lean(),
        Claim.find({ claimantId: targetUserId }).sort({ createdAt: -1 }).lean(),
        ConsentRecord.find({ userId: targetUserId }).sort({ createdAt: -1 }).lean(),
        AuditEntry.find({ actorId: targetUserId }).sort({ createdAt: -1 }).limit(50).lean(),
      ]);
      if (!userDoc) throw new HttpError(404, "User not found.");
      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "person.data_exported", "user", targetUserId);
      return Response.json({
        user: {
          id: userDoc._id.toString(),
          name: userDoc.name,
          email: userDoc.email,
          role: userDoc.role,
          department: userDoc.department,
          twoFactorEnabled: userDoc.twoFactorEnabled,
          consentVersion: userDoc.consentVersion,
          createdAt: userDoc.createdAt.toISOString(),
        },
        items: items.map((i) => ({ id: i._id.toString(), referenceCode: i.referenceCode, title: i.title, kind: i.kind, status: i.status, createdAt: i.createdAt.toISOString() })),
        claims: claims.map((c) => ({ id: c._id.toString(), referenceCode: c.referenceCode, status: c.status, createdAt: c.createdAt.toISOString() })),
        consents: consents.map((c) => ({ noticeVersion: c.noticeVersion, acceptedAt: c.acceptedAt.toISOString(), withdrawnAt: c.withdrawnAt?.toISOString() ?? null })),
        audit: audit.map((a) => ({ action: a.action, targetType: a.targetType, createdAt: a.createdAt.toISOString() })),
      });
    }

    const users = await User.find({}).sort({ createdAt: -1 }).limit(200).lean();
    const activeSessions = await Session.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { expiresAt: { $gt: new Date() } } },
      { $group: { _id: "$userId", count: { $sum: 1 } } },
    ]);
    const sessionCountMap = new Map(activeSessions.map((s) => [s._id.toString(), s.count]));

    return Response.json({
      users: users.map((u) => ({
        id: u._id.toString(),
        name: u.name,
        email: u.email,
        role: u.role,
        department: u.department,
        disabled: Boolean(u.disabledAt),
        twoFactorEnabled: Boolean(u.twoFactorEnabled),
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        consentVersion: u.consentVersion ?? "DPDP-2026.1",
        activeSessions: sessionCountMap.get(u._id.toString()) ?? 0,
        createdAt: u.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("people:manage");
    const parsed = inviteUserSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || "Enter valid user invite details.");
    await connectDatabase();
    const email = parsed.data.email.toLowerCase();
    if (await User.exists({ email })) throw new HttpError(409, "An account already exists with that email.");

    const tempPassword = parsed.data.temporaryPassword || `${randomToken().slice(0, 12)}9a`;
    const user = await User.create({
      name: parsed.data.name,
      email,
      passwordHash: await hashPassword(tempPassword),
      role: parsed.data.role,
      department: parsed.data.department || null,
      consentVersion: "DPDP-2026.1",
      consentAcceptedAt: new Date(),
    });

    await sendCampusMail({
      to: email,
      subject: "Campus Lost & Found Management Invite",
      text: `You were invited as ${parsed.data.role} on Campus Lost & Found. Sign in at /sign-in.`,
      category: "invite",
    });

    await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "person.invited", "user", user._id.toString(), {
      role: parsed.data.role,
      email,
    });

    return Response.json(
      { user: { id: user._id.toString(), name: user.name, email: user.email, role: user.role }, temporaryPassword: tempPassword },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await enforceSameOrigin(request);
    const admin = await requirePermission("people:manage");
    const body = (await request.json()) as Record<string, unknown>;
    const userId = String(body.userId ?? "");
    const action = String(body.action ?? "");
    if (!Types.ObjectId.isValid(userId)) throw new HttpError(400, "Invalid user ID.");
    await connectDatabase();

    if (action === "force_sign_out") {
      const res = await Session.deleteMany({ userId });
      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "person.forced_sign_out", "user", userId, {
        sessionsCleared: res.deletedCount,
      });
      return Response.json({ ok: true, sessionsCleared: res.deletedCount });
    }

    const user = await User.findById(userId);
    if (!user) throw new HttpError(404, "User not found.");

    if (action === "set_role") {
      const nextRole = String(body.role ?? "");
      if (!(userRoles as readonly string[]).includes(nextRole)) throw new HttpError(400, "Invalid role.");
      if (userId === admin.id && nextRole !== "admin") throw new HttpError(409, "You cannot remove your own admin role.");
      user.role = nextRole as typeof user.role;
      await user.save();
      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "person.role_changed", "user", userId, { role: nextRole });
      return Response.json({ ok: true, role: user.role });
    }

    if (action === "toggle_disable") {
      if (userId === admin.id) throw new HttpError(409, "You cannot deactivate your own account.");
      user.disabledAt = user.disabledAt ? null : new Date();
      await user.save();
      if (user.disabledAt) await Session.deleteMany({ userId: user._id });
      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "person.status_toggled", "user", userId, {
        disabled: Boolean(user.disabledAt),
      });
      return Response.json({ ok: true, disabled: Boolean(user.disabledAt) });
    }

    if (action === "toggle_2fa") {
      user.twoFactorEnabled = Boolean(body.enabled);
      if (!user.twoFactorEnabled) user.twoFactorSecretEnc = null;
      await user.save();
      await writeAudit({ id: admin.id, email: admin.email, role: admin.role }, "person.2fa_toggled", "user", userId, {
        twoFactorEnabled: user.twoFactorEnabled,
      });
      return Response.json({ ok: true, twoFactorEnabled: user.twoFactorEnabled });
    }

    throw new HttpError(400, "Unsupported user management action.");
  } catch (error) {
    return jsonError(error);
  }
}
