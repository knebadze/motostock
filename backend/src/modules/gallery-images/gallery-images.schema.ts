import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { GALLERY_PAGES } from "./gallery-pages.js";

export const galleryPageSchema = registry.register("GalleryPage", z.enum(GALLERY_PAGES));

export const galleryPageQuerySchema = z.object({ page: galleryPageSchema });

export const galleryImageIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const updateGalleryImageSchema = registry.register(
  "UpdateGalleryImageInput",
  z.object({
    // Moving a photo to another page puts it last in that page's gallery.
    page: galleryPageSchema.optional(),
    isActive: z.boolean().optional(),
  }),
);
export type UpdateGalleryImageInput = z.infer<typeof updateGalleryImageSchema>;

export const reorderGalleryImagesSchema = registry.register(
  "ReorderGalleryImagesInput",
  z.object({
    page: galleryPageSchema,
    ids: z.array(z.int().positive()).min(1),
  }),
);
export type ReorderGalleryImagesInput = z.infer<typeof reorderGalleryImagesSchema>;

export const galleryImageResponseSchema = registry.register(
  "GalleryImage",
  z.object({
    id: z.int().openapi({ example: 1 }),
    page: galleryPageSchema,
    imageUrl: z.string(),
    isActive: z.boolean(),
    sortOrder: z.int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
