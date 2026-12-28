import { prisma } from "../../config/prisma.js";
import { withNextSortOrderLock } from "../../lib/sortOrder.js";
import type { GalleryPage } from "./gallery-pages.js";

const orderBy = [{ page: "asc" as const }, { sortOrder: "asc" as const }, { id: "asc" as const }];

// Next free sortOrder at the end of one page's gallery — under the shared
// advisory lock (scoped per page) so concurrent uploads don't collide.
function lockKey(page: GalleryPage) {
  return `GalleryImage:${page}`;
}

export const galleryImagesRepository = {
  findMany() {
    return prisma.galleryImage.findMany({ orderBy });
  },

  findActiveForPage(page: GalleryPage) {
    return prisma.galleryImage.findMany({ where: { page, isActive: true }, orderBy });
  },

  findIdsForPage(page: GalleryPage) {
    return prisma.galleryImage.findMany({ where: { page }, select: { id: true } });
  },

  findById(id: number) {
    return prisma.galleryImage.findUnique({ where: { id } });
  },

  createMany(page: GalleryPage, imageUrls: string[]) {
    return withNextSortOrderLock(lockKey(page), async (tx) => {
      const { _max } = await tx.galleryImage.aggregate({ where: { page }, _max: { sortOrder: true } });
      const start = (_max.sortOrder ?? -1) + 1;
      await tx.galleryImage.createMany({
        data: imageUrls.map((imageUrl, index) => ({ page, imageUrl, sortOrder: start + index })),
      });
    });
  },

  update(id: number, data: { isActive?: boolean }) {
    return prisma.galleryImage.update({ where: { id }, data });
  },

  moveToPage(id: number, page: GalleryPage, isActive?: boolean) {
    return withNextSortOrderLock(lockKey(page), async (tx) => {
      const { _max } = await tx.galleryImage.aggregate({ where: { page }, _max: { sortOrder: true } });
      return tx.galleryImage.update({
        where: { id },
        data: { page, sortOrder: (_max.sortOrder ?? -1) + 1, ...(isActive !== undefined ? { isActive } : {}) },
      });
    });
  },

  updateImage(id: number, imageUrl: string) {
    return prisma.galleryImage.update({ where: { id }, data: { imageUrl } });
  },

  async reorder(ids: number[]) {
    await prisma.$transaction(
      ids.map((id, index) => prisma.galleryImage.update({ where: { id }, data: { sortOrder: index } })),
    );
  },

  delete(id: number) {
    return prisma.galleryImage.delete({ where: { id } });
  },
};
