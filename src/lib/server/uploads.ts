import "server-only";

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Types } from "mongoose";
import { ImageAsset } from "@/lib/server/models";
import { HttpError } from "@/lib/server/security";

const maxUploadBytes = 5 * 1024 * 1024;
const imageRoot = path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.UPLOAD_DIR ?? "data/uploads");

function assertImageSignature(bytes: Buffer): void {
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp = bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (!isJpeg && !isPng && !isWebp) throw new HttpError(400, "Upload a JPEG, PNG, or WebP image.");
}

export async function storePublicImage(file: File, ownerId: Types.ObjectId): Promise<string> {
  if (file.size <= 0 || file.size > maxUploadBytes) throw new HttpError(400, "Images must be under 5 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  assertImageSignature(input);
  const id = randomUUID();
  const absolutePath = path.join(imageRoot, `${id}.webp`);
  await mkdir(imageRoot, { recursive: true });
  let output: Buffer;
  try {
    output = await sharp(input, { limitInputPixels: 30_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
  } catch {
    throw new HttpError(400, "The selected image could not be processed.");
  }
  await writeFile(absolutePath, output, { flag: "wx", mode: 0o600 });
  try {
    await ImageAsset.create({ assetId: id, filePath: absolutePath, ownerId, contentType: "image/webp", bytes: output.byteLength, public: true });
  } catch (error) {
    await rm(absolutePath, { force: true });
    throw error;
  }
  return id;
}

export async function discardPublicImage(id: string): Promise<void> {
  const asset = await ImageAsset.findOne({ assetId: id }).select("+filePath");
  if (!asset) return;
  await rm(asset.filePath, { force: true });
  await asset.deleteOne();
}
