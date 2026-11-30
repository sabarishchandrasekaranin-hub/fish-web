import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { connectDatabase } from "@/lib/server/db";
import { ImageAsset, Item } from "@/lib/server/models";
import { HttpError, jsonError } from "@/lib/server/security";

const uploadRoot = resolve(/* turbopackIgnore: true */ process.cwd(), process.env.UPLOAD_DIR ?? "data/uploads");

export async function GET(_request: Request, { params }: { params: Promise<{ imageId: string }> }) {
  try {
    const { imageId } = await params;
    if (!/^[a-f\d-]{36}$/i.test(imageId)) throw new HttpError(404, "Image not found.");
    await connectDatabase();
    const itemReferencesImage = await Item.exists({
      imageId,
      status: { $in: ["reported", "listed", "match_suggested", "claim_submitted", "verifying", "lost", "found"] },
      approvedClaimId: null,
    });
    if (!itemReferencesImage) throw new HttpError(404, "Image not found.");
    const asset = await ImageAsset.findOne({ assetId: imageId, public: true }).select("+filePath").lean();
    if (!asset) throw new HttpError(404, "Image not found.");

    if (/^https:\/\//i.test(asset.filePath)) {
      let parsed: URL;
      try {
        parsed = new URL(asset.filePath);
      } catch {
        throw new HttpError(404, "Image not found.");
      }
      if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".blob.vercel-storage.com")) {
        throw new HttpError(404, "Image not found.");
      }
      let blobResponse: Response;
      try {
        blobResponse = await fetch(parsed.toString());
      } catch {
        blobResponse = await fetch(parsed.toString()).catch(() => {
          throw new HttpError(502, "Temporary error loading cloud image.");
        });
      }
      if (!blobResponse.ok && process.env.BLOB_READ_WRITE_TOKEN) {
        blobResponse = await fetch(parsed.toString(), {
          headers: { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}` },
        }).catch(() => blobResponse);
      }
      if (!blobResponse.ok) throw new HttpError(404, "Image not found.");
      const bytes = new Uint8Array(await blobResponse.arrayBuffer());
      return new Response(bytes, {
        headers: {
          "Content-Type": "image/webp",
          "Content-Length": String(bytes.byteLength),
          "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (!isAbsolute(asset.filePath)) throw new HttpError(404, "Image not found.");
    const pathFromRoot = relative(uploadRoot, asset.filePath);
    if (pathFromRoot.startsWith(`..${sep}`) || pathFromRoot === "..") throw new HttpError(404, "Image not found.");
    const file = await readFile(asset.filePath);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(file.byteLength),
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
