import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { uploadRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { ROLES } from "../../lib/roles.js";
import * as driveMenuController from "./drive-menu.controller.js";
import {
  createDriveMenuItemSchema,
  driveMenuItemIdParamSchema,
  driveMenuItemResponseSchema,
  reorderDriveMenuItemsSchema,
  updateDriveMenuItemSchema,
} from "./drive-menu.schema.js";

export const driveMenuRouter = Router();

// Public — only active items, for the /drive page. Before the admin gate.
driveMenuRouter.get("/public", driveMenuController.listPublic);

// Everything else: admin only (per-route, like team-members — the public
// GET above shares the prefix).
const admin = [requireAuth, requireRole(ROLES.ADMIN)];
driveMenuRouter.get("/", ...admin, driveMenuController.list);
driveMenuRouter.post("/", ...admin, validate(createDriveMenuItemSchema), driveMenuController.create);
driveMenuRouter.put("/order", ...admin, validate(reorderDriveMenuItemsSchema), driveMenuController.reorder);
driveMenuRouter.patch(
  "/:id",
  ...admin,
  validate(driveMenuItemIdParamSchema, "params"),
  validate(updateDriveMenuItemSchema),
  driveMenuController.update,
);
driveMenuRouter.post(
  "/:id/image",
  ...admin,
  uploadRateLimit,
  validate(driveMenuItemIdParamSchema, "params"),
  imageUpload().single("image"),
  driveMenuController.uploadImage,
);
driveMenuRouter.delete(
  "/:id/image",
  ...admin,
  validate(driveMenuItemIdParamSchema, "params"),
  driveMenuController.removeImage,
);
driveMenuRouter.delete("/:id", ...admin, validate(driveMenuItemIdParamSchema, "params"), driveMenuController.remove);

const security = [{ cookieAuth: [] }];
const listResponse = z.object({ items: z.array(driveMenuItemResponseSchema) });
const itemResponse = z.object({ item: driveMenuItemResponseSchema });

registry.registerPath({
  method: "get",
  path: "/drive-menu/public",
  tags: ["DriveMenu"],
  summary: "The Drive café's active menu items, in order (public)",
  responses: { 200: { description: "Items", content: { "application/json": { schema: listResponse } } } },
});
registry.registerPath({
  method: "get",
  path: "/drive-menu",
  tags: ["DriveMenu"],
  summary: "All Drive menu items (admin)",
  security,
  responses: { 200: { description: "Items", content: { "application/json": { schema: listResponse } } } },
});
registry.registerPath({
  method: "post",
  path: "/drive-menu",
  tags: ["DriveMenu"],
  summary: "Create a Drive menu item (admin)",
  security,
  request: { body: { content: { "application/json": { schema: createDriveMenuItemSchema } } } },
  responses: { 201: { description: "Created", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "patch",
  path: "/drive-menu/{id}",
  tags: ["DriveMenu"],
  summary: "Update a Drive menu item (admin)",
  security,
  request: {
    params: driveMenuItemIdParamSchema,
    body: { content: { "application/json": { schema: updateDriveMenuItemSchema } } },
  },
  responses: { 200: { description: "Updated", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "post",
  path: "/drive-menu/{id}/image",
  tags: ["DriveMenu"],
  summary: "Upload a Drive menu item's photo (admin)",
  security,
  request: {
    params: driveMenuItemIdParamSchema,
    body: { content: { "multipart/form-data": { schema: z.object({ image: z.string().openapi({ format: "binary" }) }) } } },
  },
  responses: { 200: { description: "Updated", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "delete",
  path: "/drive-menu/{id}/image",
  tags: ["DriveMenu"],
  summary: "Remove a Drive menu item's photo (admin)",
  security,
  request: { params: driveMenuItemIdParamSchema },
  responses: { 200: { description: "Updated", content: { "application/json": { schema: itemResponse } } } },
});
registry.registerPath({
  method: "put",
  path: "/drive-menu/order",
  tags: ["DriveMenu"],
  summary: "Reorder the Drive menu (admin)",
  security,
  request: { body: { content: { "application/json": { schema: reorderDriveMenuItemsSchema } } } },
  responses: { 200: { description: "Items", content: { "application/json": { schema: listResponse } } } },
});
registry.registerPath({
  method: "delete",
  path: "/drive-menu/{id}",
  tags: ["DriveMenu"],
  summary: "Delete a Drive menu item (admin)",
  security,
  request: { params: driveMenuItemIdParamSchema },
  responses: { 204: { description: "Deleted" } },
});
