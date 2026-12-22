import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { uploadRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { ROLES } from "../../lib/roles.js";
import * as specialOrderItemsController from "./special-order-items.controller.js";
import {
  createSpecialOrderItemSchema,
  specialOrderItemIdParamSchema,
  specialOrderItemResponseSchema,
  reorderSpecialOrderItemsSchema,
  updateSpecialOrderItemSchema,
} from "./special-order-items.schema.js";

export const specialOrderItemsRouter = Router();

// Public — only active items, for the /special-order page. Before the admin gate.
specialOrderItemsRouter.get("/public", specialOrderItemsController.listPublic);

// Everything else: admin only (per-route, like team-members — the public
// GET above shares the prefix).
const admin = [requireAuth, requireRole(ROLES.ADMIN)];
specialOrderItemsRouter.get("/", ...admin, specialOrderItemsController.list);
specialOrderItemsRouter.post("/", ...admin, validate(createSpecialOrderItemSchema), specialOrderItemsController.create);
specialOrderItemsRouter.put("/order", ...admin, validate(reorderSpecialOrderItemsSchema), specialOrderItemsController.reorder);
specialOrderItemsRouter.patch(
  "/:id",
  ...admin,
  validate(specialOrderItemIdParamSchema, "params"),
  validate(updateSpecialOrderItemSchema),
  specialOrderItemsController.update,
);
specialOrderItemsRouter.post(
  "/:id/image",
  ...admin,
  uploadRateLimit,
  validate(specialOrderItemIdParamSchema, "params"),
  imageUpload().single("image"),
  specialOrderItemsController.uploadImage,
);
specialOrderItemsRouter.delete(
  "/:id/image",
  ...admin,
  validate(specialOrderItemIdParamSchema, "params"),
  specialOrderItemsController.removeImage,
);
specialOrderItemsRouter.delete("/:id", ...admin, validate(specialOrderItemIdParamSchema, "params"), specialOrderItemsController.remove);

const security = [{ cookieAuth: [] }];
const listResponse = z.object({ items: z.array(specialOrderItemResponseSchema) });
const itemResponse = z.object({ item: specialOrderItemResponseSchema });

registry.registerPath({
  method: "get",
  path: "/special-order-items/public",
  tags: ["SpecialOrderItems"],
  summary: "Active special-order product types, in order (public)",
  responses: { 200: { description: "Items", content: { "application/json": { schema: listResponse } } } },
});
registry.registerPath({
  method: "get",
  path: "/special-order-items",
  tags: ["SpecialOrderItems"],
  summary: "All special-order product types (admin)",
  security,
  responses: { 200: { description: "Items", content: { "application/json": { schema: listResponse } } } },
});
registry.registerPath({
  method: "post",
  path: "/special-order-items",
  tags: ["SpecialOrderItems"],
  summary: "Create a special-order product type (admin)",
  security,
  request: { body: { content: { "application/json": { schema: createSpecialOrderItemSchema } } } },
  responses: { 201: { description: "Created", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "patch",
  path: "/special-order-items/{id}",
  tags: ["SpecialOrderItems"],
  summary: "Update a special-order product type (admin)",
  security,
  request: {
    params: specialOrderItemIdParamSchema,
    body: { content: { "application/json": { schema: updateSpecialOrderItemSchema } } },
  },
  responses: { 200: { description: "Updated", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "post",
  path: "/special-order-items/{id}/image",
  tags: ["SpecialOrderItems"],
  summary: "Upload a special-order product type's photo (admin)",
  security,
  request: {
    params: specialOrderItemIdParamSchema,
    body: { content: { "multipart/form-data": { schema: z.object({ image: z.string().openapi({ format: "binary" }) }) } } },
  },
  responses: { 200: { description: "Updated", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "delete",
  path: "/special-order-items/{id}/image",
  tags: ["SpecialOrderItems"],
  summary: "Remove a special-order product type's photo (admin)",
  security,
  request: { params: specialOrderItemIdParamSchema },
  responses: { 200: { description: "Updated", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "put",
  path: "/special-order-items/order",
  tags: ["SpecialOrderItems"],
  summary: "Reorder the special-order product types (admin)",
  security,
  request: { body: { content: { "application/json": { schema: reorderSpecialOrderItemsSchema } } } },
  responses: { 200: { description: "Items", content: { "application/json": { schema: listResponse } } } },
});
registry.registerPath({
  method: "delete",
  path: "/special-order-items/{id}",
  tags: ["SpecialOrderItems"],
  summary: "Delete a special-order product type (admin)",
  security,
  request: { params: specialOrderItemIdParamSchema },
  responses: { 204: { description: "Deleted" } },
});
