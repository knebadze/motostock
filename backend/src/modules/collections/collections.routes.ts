import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { uploadRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ROLES } from "../../lib/roles.js";
import * as collectionsController from "./collections.controller.js";
import {
  collectionCardResponseSchema,
  collectionCardsQuerySchema,
  collectionHeaderLinkResponseSchema,
  collectionIdParamSchema,
  collectionResponseSchema,
  collectionRulesSchema,
  collectionSlugParamSchema,
  createCollectionSchema,
  publicCollectionResponseSchema,
  updateCollectionSchema,
} from "./collections.schema.js";

export const collectionsRouter = Router();

// Public — the storefront sitemap and /collections/{slug} page. Before the
// admin gate.
collectionsRouter.get("/public/sitemap", collectionsController.sitemap);
// Public — the homepage "შეარჩიე საჭიროების მიხედვით" cards. Before /public/:slug.
// Public — the header's highlighted collection link. Before /public/:slug.
collectionsRouter.get("/public/header", collectionsController.headerLink);
collectionsRouter.get("/public/cards", validate(collectionCardsQuerySchema, "query"), collectionsController.cards);
collectionsRouter.get(
  "/public/:slug",
  validate(collectionSlugParamSchema, "params"),
  collectionsController.getPublic,
);

collectionsRouter.use(requireAuth, requireRole(ROLES.ADMIN));

collectionsRouter.get("/", collectionsController.list);
collectionsRouter.post("/preview-count", validate(collectionRulesSchema), collectionsController.previewCount);
collectionsRouter.post("/", validate(createCollectionSchema), collectionsController.create);
collectionsRouter.get("/:id", validate(collectionIdParamSchema, "params"), collectionsController.get);
collectionsRouter.patch(
  "/:id",
  validate(collectionIdParamSchema, "params"),
  validate(updateCollectionSchema),
  collectionsController.update,
);
collectionsRouter.post(
  "/:id/image",
  uploadRateLimit,
  validate(collectionIdParamSchema, "params"),
  imageUpload().single("image"),
  collectionsController.uploadImage,
);
collectionsRouter.post(
  "/:id/mobile-image",
  uploadRateLimit,
  validate(collectionIdParamSchema, "params"),
  imageUpload().single("image"),
  collectionsController.uploadMobileImage,
);
collectionsRouter.delete(
  "/:id/mobile-image",
  validate(collectionIdParamSchema, "params"),
  collectionsController.removeMobileImage,
);
collectionsRouter.delete("/:id", validate(collectionIdParamSchema, "params"), collectionsController.remove);

const security = [{ cookieAuth: [] }];
const itemResponse = z.object({ item: collectionResponseSchema });
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const notFound = { description: "Not found", content: json(errorResponseSchema) };

registry.registerPath({
  method: "get",
  path: "/collections/public/{slug}",
  tags: ["Collections"],
  summary: "A collection's storefront data — item is null (isLive false) when it exists but isn't showing, public",
  request: { params: collectionSlugParamSchema },
  responses: {
    200: {
      description: "Found",
      content: json(z.object({ isLive: z.boolean(), item: publicCollectionResponseSchema.nullable() })),
    },
    404: notFound,
  },
});
registry.registerPath({
  method: "get",
  path: "/collections/public/sitemap",
  tags: ["Collections"],
  summary: "Every live collection's slug and updatedAt — the frontend sitemap's feed, public",
  responses: {
    200: {
      description: "Sitemap entries",
      content: json(z.object({ items: z.array(z.object({ slug: z.string(), updatedAt: z.iso.datetime() })) })),
    },
  },
});
registry.registerPath({
  method: "get",
  path: "/collections",
  tags: ["Collections"],
  summary: "List collections",
  security,
  responses: { 200: { description: "List", content: json(z.object({ items: z.array(collectionResponseSchema) })) } },
});
registry.registerPath({
  method: "post",
  path: "/collections/preview-count",
  tags: ["Collections"],
  summary: "How many products the given (unsaved) membership rules match",
  security,
  request: { body: { content: json(collectionRulesSchema) } },
  responses: { 200: { description: "Count", content: json(z.object({ count: z.int() })) } },
});
registry.registerPath({
  method: "post",
  path: "/collections",
  tags: ["Collections"],
  summary: "Create a collection",
  security,
  request: { body: { content: json(createCollectionSchema) } },
  responses: {
    201: { description: "Created", content: json(itemResponse) },
    409: { description: "Slug taken", content: json(errorResponseSchema) },
  },
});
registry.registerPath({
  method: "get",
  path: "/collections/{id}",
  tags: ["Collections"],
  summary: "Get a collection",
  security,
  request: { params: collectionIdParamSchema },
  responses: { 200: { description: "Found", content: json(itemResponse) }, 404: notFound },
});
registry.registerPath({
  method: "patch",
  path: "/collections/{id}",
  tags: ["Collections"],
  summary: "Update a collection (each membership list given replaces the stored one)",
  security,
  request: { params: collectionIdParamSchema, body: { content: json(updateCollectionSchema) } },
  responses: { 200: { description: "Updated", content: json(itemResponse) }, 404: notFound },
});
for (const [path, summary] of [
  ["/collections/{id}/image", "Upload a collection's page banner (multipart field: image)"],
  ["/collections/{id}/mobile-image", "Upload a collection's phone-only banner (multipart field: image)"],
] as const) {
  registry.registerPath({
    method: "post",
    path,
    tags: ["Collections"],
    summary,
    security,
    request: { params: collectionIdParamSchema },
    responses: { 200: { description: "Updated", content: json(itemResponse) }, 404: notFound },
  });
}
registry.registerPath({
  method: "delete",
  path: "/collections/{id}/mobile-image",
  tags: ["Collections"],
  summary: "Remove a collection's phone-only banner",
  security,
  request: { params: collectionIdParamSchema },
  responses: { 200: { description: "Updated", content: json(itemResponse) }, 404: notFound },
});
registry.registerPath({
  method: "delete",
  path: "/collections/{id}",
  tags: ["Collections"],
  summary: "Delete a collection together with its COLLECTION hero slides",
  security,
  request: { params: collectionIdParamSchema },
  responses: { 204: { description: "Deleted" }, 404: notFound },
});

registry.registerPath({
  method: "get",
  path: "/collections/public/header",
  tags: ["Collections"],
  summary: "The collection shown as the header's highlighted link while it's live (null = none), public",
  responses: {
    200: {
      description: "Header link",
      content: {
        "application/json": { schema: z.object({ item: collectionHeaderLinkResponseSchema.nullable() }) },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/collections/public/cards",
  tags: ["Collections"],
  summary: "The live collections among the given ids, in that order — the homepage NEEDS section's cards, public",
  request: { query: z.object({ ids: z.string().openapi({ example: "3,1,7" }) }) },
  responses: {
    200: {
      description: "Cards",
      content: { "application/json": { schema: z.object({ items: z.array(collectionCardResponseSchema) }) } },
    },
  },
});
