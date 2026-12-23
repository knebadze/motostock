import { prisma } from "../../config/prisma.js";
import { deleteRequestImages } from "./callback-requests.service.js";

// Storage limitation (personal data protection law): a "call me back"
// request holds a guest's name and phone only to make that call. Once
// staff have handled it, it's kept a while for reference, then deleted.
// Open (unhandled) ones are never pruned.
export const RESOLVED_CALLBACK_RETENTION_DAYS = 90;

// Their photos are deleted with them (they used to stay on disk forever).
export async function pruneResolvedCallbackRequests() {
  const cutoff = new Date(Date.now() - RESOLVED_CALLBACK_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const where = { status: "RESOLVED" as const, resolvedAt: { lt: cutoff } };
  const withImages = await prisma.callbackRequest.findMany({
    where: { ...where, NOT: { imageUrls: { isEmpty: true } } },
    select: { imageUrls: true },
  });
  const { count } = await prisma.callbackRequest.deleteMany({ where });
  for (const row of withImages) deleteRequestImages(row.imageUrls);
  return count;
}
