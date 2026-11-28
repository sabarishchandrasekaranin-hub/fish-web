import { Types } from "mongoose";
import { helpMessageSchema } from "@/lib/campus/validation";
import { getCurrentUser } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { generateReferenceCode } from "@/lib/server/items";
import { HelpMessage } from "@/lib/server/models";
import { enforceRateLimit, enforceSameOrigin, HttpError, jsonError, requestIdentity, writeAudit } from "@/lib/server/security";

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    const identity = await requestIdentity();
    await enforceRateLimit("help-contact", identity, 10, 60 * 60 * 1000);
    const parsed = helpMessageSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || "Complete all required help form fields.");
    const user = await getCurrentUser();
    await connectDatabase();

    const referenceCode = generateReferenceCode("HLP");
    const doc = await HelpMessage.create({
      referenceCode,
      userId: user ? new Types.ObjectId(user.id) : null,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      category: parsed.data.category,
      subject: parsed.data.subject,
      message: parsed.data.message,
      status: "open",
    });

    await writeAudit(
      user ? { id: user.id, email: user.email, role: user.role } : null,
      "help.submitted",
      "help_message",
      doc._id.toString(),
      { category: parsed.data.category, referenceCode },
    );

    return Response.json({
      ticket: {
        id: doc._id.toString(),
        referenceCode,
        status: doc.status,
        createdAt: doc.createdAt.toISOString(),
      },
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
