import { prisma } from "../../config/prisma.js";

export const stockNotificationsRepository = {
  findVariantForSubscription(productVariantId: number) {
    return prisma.productVariant.findUnique({
      where: { id: productVariantId },
      select: { id: true, isActive: true, stockQuantity: true },
    });
  },

  countPendingForEmail(email: string) {
    return prisma.stockNotification.count({ where: { email } });
  },

  countCreatedSince(since: Date) {
    return prisma.stockNotification.count({ where: { createdAt: { gte: since } } });
  },

  // Idempotent: subscribing twice to the same variant just refreshes the
  // language (no duplicate email later).
  upsert(productVariantId: number, email: string, locale: string) {
    return prisma.stockNotification.upsert({
      where: { productVariantId_email: { productVariantId, email } },
      create: { productVariantId, email, locale },
      update: { locale },
    });
  },

  // Subscriptions whose variant is sellable again — oldest first, bounded
  // per sweep so a big restock can't hold one run (and the mailer) forever.
  findDue(limit: number) {
    return prisma.stockNotification.findMany({
      where: { productVariant: { isActive: true, stockQuantity: { gt: 0 } } },
      orderBy: { createdAt: "asc" },
      take: limit,
      select: {
        id: true,
        email: true,
        locale: true,
        productVariant: {
          select: {
            size: { select: { nameKa: true, nameEn: true, nameRu: true } },
            color: { select: { nameKa: true, nameEn: true, nameRu: true } },
            product: {
              select: {
                slug: true,
                nameKa: true,
                nameEn: true,
                nameRu: true,
                category: { select: { slug: true } },
              },
            },
          },
        },
      },
    });
  },

  delete(id: number) {
    return prisma.stockNotification.deleteMany({ where: { id } });
  },

  deleteOlderThan(cutoff: Date) {
    return prisma.stockNotification.deleteMany({ where: { createdAt: { lt: cutoff } } });
  },
};
