import { prisma } from "../../config/prisma.js";
import type { Prisma, SlugRedirectEntity } from "../../generated/prisma/index.js";

type Db = Prisma.TransactionClient | typeof prisma;

export const slugRedirectsRepository = {
  findEntityId(entityType: SlugRedirectEntity, oldSlug: string) {
    return prisma.slugRedirect.findUnique({
      where: { entityType_oldSlug: { entityType, oldSlug } },
      select: { entityId: true },
    });
  },

  // Re-pointed if the same old slug was recorded before (e.g. it once
  // belonged to a different, since-renamed product).
  upsert(entityType: SlugRedirectEntity, oldSlug: string, entityId: number, db: Db = prisma) {
    return db.slugRedirect.upsert({
      where: { entityType_oldSlug: { entityType, oldSlug } },
      create: { entityType, oldSlug, entityId },
      update: { entityId },
    });
  },

  deleteBySlug(entityType: SlugRedirectEntity, oldSlug: string, db: Db = prisma) {
    return db.slugRedirect.deleteMany({ where: { entityType, oldSlug } });
  },

  findProductTarget(id: number) {
    return prisma.product.findUnique({
      where: { id },
      select: { slug: true, category: { select: { slug: true } } },
    });
  },

  findCategoryTarget(id: number) {
    return prisma.category.findUnique({ where: { id }, select: { slug: true } });
  },
};
