import { connectDatabase } from "@/lib/server/db";
import { Handover, Item } from "@/lib/server/models";
import { jsonError } from "@/lib/server/security";

export async function GET() {
  try {
    await connectDatabase();
    const [reported, returned, openFound, handovers] = await Promise.all([
      Item.countDocuments({}),
      Item.countDocuments({ status: { $in: ["collected", "returned"] } }),
      Item.countDocuments({
        kind: "found",
        status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "found"] },
        approvedClaimId: null,
      }),
      Handover.countDocuments({ status: "completed" }),
    ]);
    return Response.json({ reported, returned, openFound, handovers });
  } catch (error) {
    return jsonError(error);
  }
}
