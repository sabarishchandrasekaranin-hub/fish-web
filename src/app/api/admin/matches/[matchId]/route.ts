import { Types } from "mongoose";
import { z } from "zod";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { MatchSuggestion } from "@/lib/server/models";
import { enforceSameOrigin, HttpError, jsonError, writeAudit } from "@/lib/server/security";

const reviewSchema = z.object({ state: z.enum(["reviewed", "dismissed", "linked"]) });

export async function PATCH(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  try {
    await enforceSameOrigin(request);
    const reviewer = await requirePermission("matches:manage");
    const { matchId } = await params;
    if (!Types.ObjectId.isValid(matchId)) throw new HttpError(404, "Match suggestion not found.");
    const parsed = reviewSchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, "Choose a match review status.");
    await connectDatabase();
    const match = await MatchSuggestion.findByIdAndUpdate(matchId, { $set: { state: parsed.data.state, reviewerId: reviewer.id } }, { new: true });
    if (!match) throw new HttpError(404, "Match suggestion not found.");
    await writeAudit({ id: reviewer.id, email: reviewer.email, role: reviewer.role }, `match.${parsed.data.state}`, "match_suggestion", matchId);
    return Response.json({ match: { id: match._id.toString(), state: match.state } });
  } catch (error) {
    return jsonError(error);
  }
}
