import { destroySessionResponse } from "@/lib/server/auth";
import { enforceSameOrigin, jsonError } from "@/lib/server/security";

export async function POST(request: Request) {
  try {
    await enforceSameOrigin(request);
    return await destroySessionResponse();
  } catch (error) {
    return jsonError(error);
  }
}
