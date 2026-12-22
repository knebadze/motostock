import { prisma } from "../../config/prisma.js";
import { withNextSortOrderLock } from "../../lib/sortOrder.js";

type SpecialOrderItemWriteData = {
  nameKa?: string;
  nameEn?: string;
  nameRu?: string;
  descriptionKa?: string | null;
  descriptionEn?: string | null;
  descriptionRu?: string | null;
  isActive?: boolean;
};

export const specialOrderItemsRepository = {
  findMany(onlyActive?: boolean) {
    return prisma.specialOrderItem.findMany({
      where: onlyActive ? { isActive: true } : undefined,
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  },

  findById(id: number) {
    return prisma.specialOrderItem.findUnique({ where: { id } });
  },

  // New items go last (current max sortOrder + 1), under the shared lock.
  create(data: Required<SpecialOrderItemWriteData>) {
    return withNextSortOrderLock("SpecialOrderItem", async (tx) => {
      const { _max } = await tx.specialOrderItem.aggregate({ _max: { sortOrder: true } });
      return tx.specialOrderItem.create({ data: { ...data, sortOrder: (_max.sortOrder ?? -1) + 1 } });
    });
  },

  update(id: number, data: SpecialOrderItemWriteData) {
    return prisma.specialOrderItem.update({ where: { id }, data });
  },

  updateImage(id: number, imageUrl: string | null) {
    return prisma.specialOrderItem.update({ where: { id }, data: { imageUrl } });
  },

  reorder(ids: number[]) {
    return prisma.$transaction(
      ids.map((id, index) => prisma.specialOrderItem.update({ where: { id }, data: { sortOrder: index } })),
    );
  },

  delete(id: number) {
    return prisma.specialOrderItem.delete({ where: { id } });
  },
};
