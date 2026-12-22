import { prisma } from "../../config/prisma.js";

// DAILY_DEACTIVATE_EXPIRED: hero slides and collections whose own optional
// endDate has passed get isActive = false, so the admin lists show them as
// off (the storefront already hid them at endDate). Extending the date
// later does not switch them back on — the admin turns the toggle on again.
// Collections are still deleted later by DAILY_PRUNE_EXPIRED_COLLECTIONS.
export async function deactivateExpired(now = new Date()) {
  const [slides, collections] = await prisma.$transaction([
    prisma.heroSlide.updateMany({ where: { isActive: true, endDate: { lt: now } }, data: { isActive: false } }),
    prisma.collection.updateMany({ where: { isActive: true, endDate: { lt: now } }, data: { isActive: false } }),
  ]);
  return { slidesDeactivated: slides.count, collectionsDeactivated: collections.count };
}
