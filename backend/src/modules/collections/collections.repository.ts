import { prisma } from "../../config/prisma.js";
import type { Prisma } from "../../generated/prisma/index.js";

export const collectionInclude = {
  categories: { select: { categoryId: true, brandIds: true } },
  brands: { select: { productBrandId: true } },
  products: {
    select: { productId: true, product: { select: { nameKa: true } } },
    orderBy: { createdAt: "asc" },
  },
} as const satisfies Prisma.CollectionInclude;

export type CollectionRow = Prisma.CollectionGetPayload<{ include: typeof collectionInclude }>;

type CollectionScalarData = {
  slug?: string;
  nameKa?: string;
  nameEn?: string;
  nameRu?: string;
  descriptionKa?: string | null;
  descriptionEn?: string | null;
  descriptionRu?: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
  newSince?: Date | null;
  youtubeVideoId?: string | null;
  isActive?: boolean;
  onSaleOnly?: boolean;
  showInHeader?: boolean;
  headerColor?: string | null;
};

// Replace-all semantics for each membership list that's given (undefined =
// leave that list alone) — the admin form always sends the full list.
type MembershipData = {
  categories?: { categoryId: number; brandIds: number[] }[];
  brandIds?: number[];
  productIds?: number[];
};

function membershipWrites(data: MembershipData, isUpdate: boolean) {
  return {
    ...(data.categories !== undefined
      ? {
          categories: {
            ...(isUpdate ? { deleteMany: {} } : {}),
            create: data.categories.map((row) => ({ categoryId: row.categoryId, brandIds: row.brandIds })),
          },
        }
      : {}),
    ...(data.brandIds !== undefined
      ? {
          brands: {
            ...(isUpdate ? { deleteMany: {} } : {}),
            create: data.brandIds.map((productBrandId) => ({ productBrandId })),
          },
        }
      : {}),
    ...(data.productIds !== undefined
      ? {
          products: {
            ...(isUpdate ? { deleteMany: {} } : {}),
            create: data.productIds.map((productId) => ({ productId })),
          },
        }
      : {}),
  };
}

export const collectionsRepository = {
  findMany() {
    return prisma.collection.findMany({ include: collectionInclude, orderBy: { createdAt: "desc" } });
  },

  findById(id: number) {
    return prisma.collection.findUnique({ where: { id }, include: collectionInclude });
  },

  findBySlug(slug: string) {
    return prisma.collection.findUnique({ where: { slug }, include: collectionInclude });
  },

  // Membership rules only — for the product-list filter.
  findRules(id: number) {
    return prisma.collection.findUnique({
      where: { id },
      select: {
        newSince: true,
        onSaleOnly: true,
        categories: { select: { categoryId: true, brandIds: true } },
        brands: { select: { productBrandId: true } },
        products: { select: { productId: true } },
      },
    });
  },

  // A save that turns showInHeader on switches it off on every other
  // collection in the same transaction — one header link at a time.
  create(data: CollectionScalarData & { slug: string; nameKa: string; nameEn: string; nameRu: string } & MembershipData) {
    const { categories, brandIds, productIds, ...scalars } = data;
    return prisma.$transaction(async (tx) => {
      if (scalars.showInHeader) {
        await tx.collection.updateMany({ where: { showInHeader: true }, data: { showInHeader: false } });
      }
      return tx.collection.create({
        data: { ...scalars, ...membershipWrites({ categories, brandIds, productIds }, false) },
        include: collectionInclude,
      });
    });
  },

  update(id: number, data: CollectionScalarData & MembershipData) {
    const { categories, brandIds, productIds, ...scalars } = data;
    return prisma.$transaction(async (tx) => {
      if (scalars.showInHeader) {
        await tx.collection.updateMany({
          where: { showInHeader: true, id: { not: id } },
          data: { showInHeader: false },
        });
      }
      return tx.collection.update({
        where: { id },
        data: { ...scalars, ...membershipWrites({ categories, brandIds, productIds }, true) },
        include: collectionInclude,
      });
    });
  },

  // The header link's collection (live check is the caller's).
  findHeaderCollection() {
    return prisma.collection.findFirst({
      where: { showInHeader: true, isActive: true },
      select: {
        slug: true,
        nameKa: true,
        nameEn: true,
        nameRu: true,
        headerColor: true,
        isActive: true,
        startDate: true,
        endDate: true,
      },
      orderBy: { updatedAt: "desc" },
    });
  },

  updateImages(id: number, data: { imageUrl?: string | null; mobileImageUrl?: string | null }) {
    return prisma.collection.update({ where: { id }, data, include: collectionInclude });
  },

  delete(id: number) {
    return prisma.collection.delete({ where: { id } });
  },

  countProducts(where: Prisma.ProductWhereInput) {
    return prisma.product.count({
      where: { AND: [where, { variants: { some: { isActive: true } } }] },
    });
  },

  async existingIds(model: "category" | "productBrand" | "product", ids: number[]) {
    if (ids.length === 0) return new Set<number>();
    const where = { id: { in: ids } };
    const select = { id: true } as const;
    const rows =
      model === "category"
        ? await prisma.category.findMany({ where, select })
        : model === "productBrand"
          ? await prisma.productBrand.findMany({ where, select })
          : await prisma.product.findMany({ where, select });
    return new Set(rows.map((row) => row.id));
  },
};
