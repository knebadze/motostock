import fs from "node:fs";
import path from "node:path";
import { processImageForDisk } from "./image-processing.js";
import { logger } from "./logger.js";
import { UPLOAD_ROOT } from "./storage.js";

// Customer-submitted photos (special-order / workshop-booking forms, sent
// anonymously) — personal data (plates, faces, documents) that only staff
// should see. Unlike storage.ts's saveUploadedImage they are NEVER public:
//  - always on local disk, never Cloudinary (a public CDN),
//  - under uploads/_private, which app.ts refuses to serve statically,
//  - read only through an ADMIN/OPERATOR route
//    (GET /api/callback-requests/:id/images/:index).
// Kept inside uploads/ so the existing persistent uploads volume
// (docker-compose) covers them with no deployment change.
//
// Stored in the DB as "private:<subfolder>/<filename>" — never a URL.
export const PRIVATE_UPLOAD_DIRNAME = "_private";
const PRIVATE_ROOT = path.join(UPLOAD_ROOT, PRIVATE_UPLOAD_DIRNAME);
const PRIVATE_REF_PREFIX = "private:";

export function isPrivateImageRef(value: string): boolean {
  return value.startsWith(PRIVATE_REF_PREFIX);
}

export async function savePrivateImage(subfolder: string, file: Express.Multer.File): Promise<string> {
  const dir = path.join(PRIVATE_ROOT, subfolder);
  fs.mkdirSync(dir, { recursive: true });
  // Same decode + re-encode as public uploads: strips EXIF (incl. GPS) and
  // anything that isn't a real image.
  const { buffer, extension } = await processImageForDisk(file.buffer);
  const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `${PRIVATE_REF_PREFIX}${subfolder}/${filename}`;
}

// Absolute path for a stored ref — null for anything that isn't a private
// ref or would resolve outside the private root (path traversal).
export function resolvePrivateImagePath(ref: string): string | null {
  if (!isPrivateImageRef(ref)) return null;
  const filePath = path.resolve(PRIVATE_ROOT, ref.slice(PRIVATE_REF_PREFIX.length));
  if (!filePath.startsWith(PRIVATE_ROOT + path.sep)) return null;
  return filePath;
}

export function deletePrivateImage(ref: string): void {
  const filePath = resolvePrivateImagePath(ref);
  if (!filePath) return;
  try {
    fs.rmSync(filePath, { force: true });
  } catch (err) {
    logger.error({ err, ref }, "Failed to delete a private uploaded image");
  }
}
