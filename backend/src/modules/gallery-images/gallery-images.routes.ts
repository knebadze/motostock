import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { uploadRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ROLES } from "../../lib/roles.js";
import * as galleryImagesController from "./gallery-images.controller.js";
import {
  galleryImageIdParamSchema,
  galleryImageResponseSchema,
  galleryPageQuerySchema,
  reorderGalleryImagesSchema,
  updateGalleryImageSchema,
} from "./gallery-images.schema.js";

export const galleryImagesRouter = Router();

// Max photos per upload request (the admin can upload again for more).
const MAX_FILES_PER_UPLOAD = 10;

// Public — one page's active photos. Registered before the admin gate, same
// narrow-public-endpoint pattern as /team-members/public.
galleryImagesRouter.get("/public", validate(galleryPageQuerySchema, "query"), galleryImagesController.listPublic);

galleryImagesRouter.use(requireAuth, requireRole(ROLES.ADMIN));

galleryImagesRouter.get("/", galleryImagesController.list);
// Multipart "images" (1–10 files); the target page is a query param so it's
// validated before Multer reads the files.
galleryImagesRouter.post(
  "/",
  uploadRateLimit,
  validate(galleryPageQuerySchema, "query"),
  imageUpload().array("images", MAX_FILES_PER_UPLOAD),
  galleryImagesController.upload,
);
galleryImagesRouter.put("/order", validate(reorderGalleryImagesSchema), galleryImagesController.reorder);
galleryImagesRouter.patch(
  "/:id",
  validate(galleryImageIdParamSchema, "params"),
  validate(updateGalleryImageSchema),
  galleryImagesController.update,
);
galleryImagesRouter.post(
  "/:id/image",
  uploadRateLimit,
  validate(galleryImageIdParamSchema, "params"),
  imageUpload().single("image"),
  galleryImagesController.replaceImage,
);
galleryImagesRouter.delete("/:id", validate(galleryImageIdParamSchema, "params"), galleryImagesController.remove);

const security = [{ cookieAuth: [] }];
const listResponse = z.object({ items: z.array(galleryImageResponseSchema) });
const itemResponse = z.object({ item: galleryImageResponseSchema });
const notFound = { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } };

registry.registerPath({
  method: "get",
  path: "/gallery-images/public",
  tags: ["GalleryImages"],
  summary: "List one page's active gallery photos (public)",
  request: { query: galleryPageQuerySchema },
  responses: {
    200: { description: "Active photos, in order", content: { "application/json": { schema: listResponse } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/gallery-images",
  tags: ["GalleryImages"],
  summary: "List every gallery photo, all pages (admin)",
  security,
  responses: {
    200: { description: "Photos", content: { "application/json": { schema: listResponse } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/gallery-images",
  tags: ["GalleryImages"],
  summary: "Upload photos to a page's gallery (multipart field 'images', up to 10)",
  security,
  request: { query: galleryPageQuerySchema },
  responses: {
    201: { description: "Uploaded — full list", content: { "application/json": { schema: listResponse } } },
    400: { description: "Invalid input", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "put",
  path: "/gallery-images/order",
  tags: ["GalleryImages"],
  summary: "Reorder one page's gallery",
  security,
  request: { body: { content: { "application/json": { schema: reorderGalleryImagesSchema } } } },
  responses: {
    200: { description: "Reordered — full list", content: { "application/json": { schema: listResponse } } },
    400: { description: "Id set mismatch", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/gallery-images/{id}",
  tags: ["GalleryImages"],
  summary: "Move a photo to another page / toggle it",
  security,
  request: {
    params: galleryImageIdParamSchema,
    body: { content: { "application/json": { schema: updateGalleryImageSchema } } },
  },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: itemResponse } } },
    404: notFound,
  },
});

registry.registerPath({
  method: "post",
  path: "/gallery-images/{id}/image",
  tags: ["GalleryImages"],
  summary: "Replace a gallery photo's image (multipart field 'image')",
  security,
  request: { params: galleryImageIdParamSchema },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: itemResponse } } },
    404: notFound,
  },
});

registry.registerPath({
  method: "delete",
  path: "/gallery-images/{id}",
  tags: ["GalleryImages"],
  summary: "Delete a gallery photo",
  security,
  request: { params: galleryImageIdParamSchema },
  responses: {
    204: { description: "Deleted" },
    404: notFound,
  },
});
