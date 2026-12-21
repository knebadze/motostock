import { prisma } from "../../config/prisma.js";
import { withNextSortOrderLock } from "../../lib/sortOrder.js";

type DriveMenuItemWriteData = {
  nameKa?: string;
  nameEn?: string;
  nameRu?: string;
  price?: number;
  isActive?: boolean;
};

export const driveMenuRepository = {
  findMany(onlyActive?: boolean) {
    return prisma.driveMenuItem.findMany({
      where: onlyActive ? { isActive: true } : undefined,
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  },

  findById(id: number) {
    return prisma.driveMenuItem.findUnique({ where: { id } });
  },

  // New items go last (current max sortOrder + 1), under the shared lock.
  create(data: Required<DriveMenuItemWriteData>) {
    return withNextSortOrderLock("DriveMenuItem", async (tx) => {
      const { _max } = await tx.driveMenuItem.aggregate({ _max: { sortOrder: true } });
      return tx.driveMenuItem.create({ data: { ...data, sortOrder: (_max.sortOrder ?? -1) + 1 } });
    });
  },

  update(id: number, data: DriveMenuItemWriteData) {
    return prisma.driveMenuItem.update({ where: { id }, data });
  },

  updateImage(id: number, imageUrl: string | null) {
    return prisma.driveMenuItem.update({ where: { id }, data: { imageUrl } });
  },

  reorder(ids: number[]) {
    return prisma.$transaction(
      ids.map((id, index) => prisma.driveMenuItem.update({ where: { id }, data: { sortOrder: index } })),
    );
  },

  delete(id: number) {
    return prisma.driveMenuItem.delete({ where: { id } });
  },
};
