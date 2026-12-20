import { prisma } from "../../config/prisma.js";
import { deleteCollectionWithSlides } from "./collections.service.js";

// How long an expired collection lingers before the prune job deletes it.
// Meanwhile its page redirects to /shop (old links, shares and search
// results keep landing somewhere useful) and the admin can still extend it.
export const EXPIRED_COLLECTION_RETENTION_DAYS = 30;

// DAILY_PRUNE_EXPIRED_COLLECTIONS: deletes collections whose endDate passed
// more than the retention window ago, with their COLLECTION slides and
// image files. A collection with no endDate never expires.
export async function pruneExpiredCollections(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - EXPIRED_COLLECTION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const expired = await prisma.collection.findMany({
    where: { endDate: { lt: cutoff } },
    select: { id: true },
  });
  let deleted = 0;
  for (const { id } of expired) {
    if (await deleteCollectionWithSlides(id)) deleted += 1;
  }
  return deleted;
}
