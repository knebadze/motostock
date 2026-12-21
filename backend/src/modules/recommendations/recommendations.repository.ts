import { prisma } from "../../config/prisma.js";
import type { Prisma } from "../../generated/prisma/index.js";

export const recommendationsRepository = {
  // A user's purchases (cancelled orders don't count) with when each was
  // ordered — "recommended for you" excludes bought products and applies
  // the category repurchase rules from the latest purchase. OrderItem only
  // stores productVariantId, so the product is reached through the variant.
  findPurchases(userId: number) {
    return prisma.orderItem.findMany({
      where: {
        order: { userId, status: { key: { not: "CANCELLED" } } },
        itemType: "PRODUCT_VARIANT",
        productVariantId: { not: null },
      },
      select: {
        order: { select: { createdAt: true } },
        productVariant: {
          select: { product: { select: { id: true, categoryId: true, productBrandId: true } } },
        },
      },
    });
  },

  // Saved products, newest first — a user's or a signed-out visitor's
  // (guest-id cookie) wishlist.
  findWishlistProducts(owner: { userId: number } | { guestId: string }) {
    return prisma.wishlistItem.findMany({
      where: { ...owner, itemType: "PRODUCT", productId: { not: null } },
      select: { product: { select: { id: true, categoryId: true, productBrandId: true } } },
      orderBy: { createdAt: "desc" },
    });
  },

  // Season attribute option keys (SUMMER / WINTER / ALL_SEASON — see
  // lib/season.ts) of the given products.
  findSeasonKeys(productIds: number[], keys: string[]) {
    return prisma.productAttributeValue.findMany({
      where: { productId: { in: productIds }, option: { key: { in: keys } } },
      select: { productId: true, option: { select: { key: true } } },
    });
  },

  // Lean rows (no card data) of every product matching `where` that's on
  // sale (an active variant) and not in `excludeIds` — the pool the
  // recommendation ranking scores in memory, with each product's season
  // option key (if it has one of `seasonKeys`). Bounded, newest first, so a
  // huge match set can't turn into an unbounded read.
  findCandidateRows(where: Prisma.ProductWhereInput, excludeIds: number[], take: number, seasonKeys: string[]) {
    return prisma.product.findMany({
      where: {
        AND: [
          where,
          { variants: { some: { isActive: true } } },
          ...(excludeIds.length > 0 ? [{ id: { notIn: excludeIds } }] : []),
        ],
      },
      select: {
        id: true,
        categoryId: true,
        productBrandId: true,
        attributeValues: {
          where: { option: { key: { in: seasonKeys } } },
          select: { option: { select: { key: true } } },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
      take,
    });
  },

  // Curated "frequently bought together" pairs (ProductBuyTogether) of the
  // given products.
  findBuyTogetherPairs(productIds: number[]) {
    return prisma.productBuyTogether.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, relatedProductId: true },
    });
  },

  findGarageVehicleCatalogIds(userId: number) {
    return prisma.garageVehicle.findMany({ where: { userId }, select: { vehicleCatalogId: true } });
  },
};
