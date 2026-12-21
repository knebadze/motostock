import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { uploadRateLimit, vehicleCatalogSubmitRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload, spreadsheetUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ROLES } from "../../lib/roles.js";
import * as vehicleCatalogController from "./vehicle-catalog.controller.js";
import {
  bulkImportVehicleCatalogResponseSchema,
  createVehicleCatalogSchema,
  vehicleCatalogByIdsQuerySchema,
  submitVehicleCatalogSchema,
  updateVehicleCatalogSchema,
  vehicleCatalogIdParamSchema,
  vehicleCatalogListQuerySchema,
  vehicleCatalogOptionResponseSchema,
  vehicleCatalogOptionSearchQuerySchema,
  vehicleCatalogResponseSchema,
} from "./vehicle-catalog.schema.js";
import { garageVehicleResponseSchema } from "../garage/garage.schema.js";

export const vehicleCatalogRouter = Router();

// Staff only (the admin catalog screen) and always paginated — the full
// ~3,500-entry catalog with every spec column was an unbounded public
// response. Pickers use the lean, public GET /options instead.
vehicleCatalogRouter.get(
  "/",
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(vehicleCatalogListQuerySchema, "query"),
  vehicleCatalogController.list,
);
// Public, like GET / — registered before /:id so the literal "options"
// segment isn't swallowed by the :id param route.
vehicleCatalogRouter.get("/options", vehicleCatalogController.listOptions);
// Public — the same list, compact (the storefront's vehicle pickers).
vehicleCatalogRouter.get("/options/compact", vehicleCatalogController.listOptionsCompact);
// Staff only: the admin fitment picker's server-side search (see
// vehicleCatalogOptionSearchQuerySchema).
vehicleCatalogRouter.get(
  "/options/search",
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(vehicleCatalogOptionSearchQuerySchema, "query"),
  vehicleCatalogController.searchOptions,
);
// Public sitemap feed — see listVehicleCatalogOptionsWithCompatibleProducts.
vehicleCatalogRouter.get(
  "/options/with-compatible-products",
  vehicleCatalogController.listOptionsWithCompatibleProducts,
);
// Public: resolves a guest's cookie garage (ids only) to full entries.
// Before /:id so "public" isn't read as an id.
vehicleCatalogRouter.get(
  "/public/by-ids",
  validate(vehicleCatalogByIdsQuerySchema, "query"),
  vehicleCatalogController.getByIds,
);
vehicleCatalogRouter.get(
  "/:id",
  validate(vehicleCatalogIdParamSchema, "params"),
  vehicleCatalogController.getOne,
);
vehicleCatalogRouter.post(
  "/submit",
  requireAuth,
  vehicleCatalogSubmitRateLimit,
  validate(submitVehicleCatalogSchema),
  vehicleCatalogController.submit,
);

vehicleCatalogRouter.use(requireAuth, requireRole(ROLES.ADMIN));

vehicleCatalogRouter.post(
  "/",
  validate(createVehicleCatalogSchema),
  vehicleCatalogController.create,
);
vehicleCatalogRouter.patch(
  "/:id",
  validate(vehicleCatalogIdParamSchema, "params"),
  validate(updateVehicleCatalogSchema),
  vehicleCatalogController.update,
);
vehicleCatalogRouter.delete(
  "/:id",
  validate(vehicleCatalogIdParamSchema, "params"),
  vehicleCatalogController.remove,
);
vehicleCatalogRouter.post(
  "/:id/image",
  uploadRateLimit,
  validate(vehicleCatalogIdParamSchema, "params"),
  imageUpload().single("image"),
  vehicleCatalogController.uploadImage,
);
vehicleCatalogRouter.get("/bulk-import/template", vehicleCatalogController.downloadTemplate);
vehicleCatalogRouter.post(
  "/bulk-import",
  spreadsheetUpload().single("file"),
  vehicleCatalogController.bulkImport,
);

const security = [{ cookieAuth: [] }];
// total/page/pageSize are only populated when the caller requests
// pagination (page and/or pageSize query params) — see
// listVehicleCatalog's comment in vehicle-catalog.service.ts. Every
// full-list caller omits them and gets every matching row back in `items`.
const listResponse = z.object({
  items: z.array(vehicleCatalogResponseSchema),
  total: z.int(),
  page: z.int(),
  pageSize: z.int(),
});
const itemResponse = z.object({ item: vehicleCatalogResponseSchema });

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog",
  tags: ["VehicleCatalog"],
  summary: "List vehicle catalog entries, paginated (admin/operator)",
  security: [{ cookieAuth: [] }],
  request: { query: vehicleCatalogListQuerySchema },
  responses: {
    200: { description: "Vehicle catalog list", content: { "application/json": { schema: listResponse } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/public/by-ids",
  tags: ["VehicleCatalog"],
  summary: "Catalog entries for up to 10 ids (a guest garage cookie), public",
  request: { query: z.object({ ids: z.string().openapi({ example: "12,57" }) }) },
  responses: {
    200: { description: "Entries (unknown ids omitted)", content: { "application/json": { schema: z.object({ items: z.array(vehicleCatalogResponseSchema) }) } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/options",
  tags: ["VehicleCatalog"],
  summary: "Every catalog entry in the lean picker shape (id, category, brand, model, variant, years) — public",
  responses: {
    200: {
      description: "Vehicle catalog options",
      content: { "application/json": { schema: z.object({ items: z.array(vehicleCatalogOptionResponseSchema) }) } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/options/with-compatible-products",
  tags: ["VehicleCatalog"],
  summary: "Catalog entries (lean picker shape) that at least one active product fits — sitemap feed, public",
  responses: {
    200: {
      description: "Vehicle catalog options with compatible products",
      content: { "application/json": { schema: z.object({ items: z.array(vehicleCatalogOptionResponseSchema) }) } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/{id}",
  tags: ["VehicleCatalog"],
  summary: "Get a vehicle catalog entry by id",
  request: { params: vehicleCatalogIdParamSchema },
  responses: {
    200: { description: "Vehicle catalog entry", content: { "application/json": { schema: itemResponse } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/vehicle-catalog/submit",
  tags: ["VehicleCatalog"],
  summary: "Self-service: submit a new vehicle catalog entry (existing brand/model only) and add it to the caller's garage",
  security,
  request: { body: { content: { "application/json": { schema: submitVehicleCatalogSchema } } } },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: z.object({ item: garageVehicleResponseSchema }) } } },
    400: { description: "Invalid references", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/vehicle-catalog",
  tags: ["VehicleCatalog"],
  summary: "Create a vehicle catalog entry",
  security,
  request: { body: { content: { "application/json": { schema: createVehicleCatalogSchema } } } },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Invalid references", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/vehicle-catalog/{id}",
  tags: ["VehicleCatalog"],
  summary: "Update a vehicle catalog entry",
  security,
  request: {
    params: vehicleCatalogIdParamSchema,
    body: { content: { "application/json": { schema: updateVehicleCatalogSchema } } },
  },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Invalid references", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "delete",
  path: "/vehicle-catalog/{id}",
  tags: ["VehicleCatalog"],
  summary: "Delete a vehicle catalog entry",
  security,
  request: { params: vehicleCatalogIdParamSchema },
  responses: {
    204: { description: "Deleted" },
    400: { description: "In use, cannot delete", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/bulk-import/template",
  tags: ["VehicleCatalog"],
  summary: "Download the bulk-import Excel template, prefilled with classifier reference sheets",
  security,
  responses: {
    200: {
      description: "Excel template",
      content: {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: z.string().openapi({ format: "binary" }) },
      },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/vehicle-catalog/bulk-import",
  tags: ["VehicleCatalog"],
  summary: "Bulk-create vehicle catalog entries from an uploaded Excel file",
  security,
  request: {
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({ file: z.string().openapi({ format: "binary" }) }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Per-row import results",
      content: { "application/json": { schema: bulkImportVehicleCatalogResponseSchema } },
    },
    400: { description: "Invalid file", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/vehicle-catalog/{id}/image",
  tags: ["VehicleCatalog"],
  summary: "Upload a vehicle catalog image",
  security,
  request: {
    params: vehicleCatalogIdParamSchema,
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({ image: z.string().openapi({ format: "binary" }) }),
        },
      },
    },
  },
  responses: {
    200: { description: "Uploaded", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Invalid file", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/options/search",
  tags: ["VehicleCatalog"],
  summary: "Admin catalog picker — word search over the option list (or the given ids), a page of matches",
  security: [{ cookieAuth: [] }],
  request: { query: vehicleCatalogOptionSearchQuerySchema },
  responses: {
    200: {
      description: "Matching catalog options",
      content: { "application/json": { schema: z.object({ items: z.array(vehicleCatalogOptionResponseSchema) }) } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/vehicle-catalog/options/compact",
  tags: ["VehicleCatalog"],
  summary: "The picker option list, compact: categories/brands/models once, entries as [id, modelId, variant, yearFrom, yearTo]",
  responses: {
    200: {
      description: "Compact option list",
      content: {
        "application/json": {
          schema: z.object({
            categories: z.array(z.object({ id: z.int(), name: z.object({ ka: z.string(), en: z.string(), ru: z.string() }), slug: z.string() })),
            brands: z.array(z.object({ id: z.int(), name: z.string(), slug: z.string() })),
            models: z.array(
              z.object({ id: z.int(), name: z.string(), slug: z.string(), brandId: z.int(), categoryId: z.int() }),
            ),
            entries: z.array(z.tuple([z.int(), z.int(), z.string(), z.int().nullable(), z.int().nullable()])),
          }),
        },
      },
    },
  },
});
