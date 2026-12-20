import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { uploadRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ROLES } from "../../lib/roles.js";
import * as garageController from "./garage.controller.js";
import {
  createGarageVehicleSchema,
  importGarageVehiclesSchema,
  garageUserIdParamSchema,
  garageVehicleIdParamSchema,
  garageVehicleResponseSchema,
  updateGarageVehicleSchema,
} from "./garage.schema.js";

export const garageRouter = Router();

// Path-scoped — see addresses.routes.ts for why an unscoped .use() here
// would break other routers sharing the /api/users mount prefix (this is
// exactly the bug that made guest wishlist access 401 despite being
// enabled: this router, mounted before wishlistRouter, was rejecting the
// request before it ever reached wishlistRouter's own, more permissive
// check).
garageRouter.use("/me/garage", requireAuth);

garageRouter.get("/me/garage", garageController.list);
garageRouter.post("/me/garage", validate(createGarageVehicleSchema), garageController.create);
// A guest's cookie garage, handed over after sign-in.
garageRouter.post("/me/garage/import", validate(importGarageVehiclesSchema), garageController.importVehicles);
garageRouter.post(
  "/me/garage/:id/primary",
  validate(garageVehicleIdParamSchema, "params"),
  garageController.setPrimary,
);
garageRouter.patch(
  "/me/garage/:id",
  validate(garageVehicleIdParamSchema, "params"),
  validate(updateGarageVehicleSchema),
  garageController.update,
);
garageRouter.post(
  "/me/garage/:id/image",
  uploadRateLimit,
  validate(garageVehicleIdParamSchema, "params"),
  imageUpload().single("image"),
  garageController.uploadImage,
);
garageRouter.delete(
  "/me/garage/:id",
  validate(garageVehicleIdParamSchema, "params"),
  garageController.remove,
);

// Admin workshop screen — add/list a vehicle for any customer (walk-in or
// registered). Registered after the literal "/me/garage" routes above, so
// those still resolve first; ":userId" here never matches "me" in practice
// because a matching request would already have been handled by that exact
// route before reaching this one.
garageRouter.get(
  "/:userId/garage",
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(garageUserIdParamSchema, "params"),
  garageController.adminList,
);
garageRouter.post(
  "/:userId/garage",
  requireAuth,
  // OPERATOR too — a new walk-in's bike has to be added before any service
  // record can be logged on it.
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(garageUserIdParamSchema, "params"),
  validate(createGarageVehicleSchema),
  garageController.adminCreate,
);

const security = [{ cookieAuth: [] }];
const listResponse = z.object({ items: z.array(garageVehicleResponseSchema) });
const itemResponse = z.object({ item: garageVehicleResponseSchema });

registry.registerPath({
  method: "post",
  path: "/users/me/garage/import",
  tags: ["Garage"],
  summary: "Import a guest's cookie garage after sign-in (skips duplicates and invalid entries)",
  security: [{ cookieAuth: [] }],
  request: { body: { content: { "application/json": { schema: importGarageVehiclesSchema } } } },
  responses: {
    200: {
      description: "Imported count and the full garage",
      content: { "application/json": { schema: z.object({ imported: z.int(), items: z.array(garageVehicleResponseSchema) }) } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/users/me/garage/{id}/primary",
  tags: ["Garage"],
  summary: "Make a vehicle the customer's primary one",
  security: [{ cookieAuth: [] }],
  request: { params: garageVehicleIdParamSchema },
  responses: {
    200: { description: "The full garage", content: { "application/json": { schema: z.object({ items: z.array(garageVehicleResponseSchema) }) } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/users/me/garage",
  tags: ["Garage"],
  summary: "List the currently authenticated user's garage vehicles",
  security,
  responses: {
    200: { description: "Garage vehicles", content: { "application/json": { schema: listResponse } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/users/me/garage",
  tags: ["Garage"],
  summary: "Add an existing catalog vehicle to the caller's garage",
  security,
  request: { body: { content: { "application/json": { schema: createGarageVehicleSchema } } } },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Invalid references", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/users/me/garage/{id}",
  tags: ["Garage"],
  summary: "Update one of the caller's garage vehicles",
  security,
  request: {
    params: garageVehicleIdParamSchema,
    body: { content: { "application/json": { schema: updateGarageVehicleSchema } } },
  },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Invalid references", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/users/me/garage/{id}/image",
  tags: ["Garage"],
  summary: "Upload a photo of one of the caller's own garage vehicles",
  security,
  request: { params: garageVehicleIdParamSchema },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Missing or invalid image", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "delete",
  path: "/users/me/garage/{id}",
  tags: ["Garage"],
  summary: "Remove one of the caller's garage vehicles",
  security,
  request: { params: garageVehicleIdParamSchema },
  responses: {
    204: { description: "Deleted" },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/users/{userId}/garage",
  tags: ["Garage"],
  summary: "List a given customer's garage vehicles (admin/operator, workshop screen)",
  security,
  request: { params: garageUserIdParamSchema },
  responses: {
    200: { description: "Garage vehicles", content: { "application/json": { schema: listResponse } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/users/{userId}/garage",
  tags: ["Garage"],
  summary: "Add a catalog vehicle to a given customer's garage (admin/operator, workshop screen)",
  security,
  request: {
    params: garageUserIdParamSchema,
    body: { content: { "application/json": { schema: createGarageVehicleSchema } } },
  },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: itemResponse } } },
    400: { description: "Invalid references", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
  },
});
