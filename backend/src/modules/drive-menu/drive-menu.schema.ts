import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";
import { MAX_DECIMAL_10_2 } from "../../lib/money.js";

const nameFieldSchema = z.object({
  ka: z.string().trim().min(1).max(80),
  en: z.string().trim().min(1).max(80),
  ru: z.string().trim().min(1).max(80),
});

export const createDriveMenuItemSchema = registry.register(
  "CreateDriveMenuItemInput",
  z.object({
    name: nameFieldSchema.openapi({ example: { ka: "ესპრესო", en: "Espresso", ru: "Эспрессо" } }),
    price: z.number().positive().max(MAX_DECIMAL_10_2),
    isActive: z.boolean().optional(),
  }),
);
export type CreateDriveMenuItemInput = z.infer<typeof createDriveMenuItemSchema>;

export const updateDriveMenuItemSchema = registry.register(
  "UpdateDriveMenuItemInput",
  createDriveMenuItemSchema.partial(),
);
export type UpdateDriveMenuItemInput = z.infer<typeof updateDriveMenuItemSchema>;

export const driveMenuItemIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const reorderDriveMenuItemsSchema = registry.register(
  "ReorderDriveMenuItemsInput",
  z.object({ ids: z.array(z.int().positive()).min(1).max(500) }),
);
export type ReorderDriveMenuItemsInput = z.infer<typeof reorderDriveMenuItemsSchema>;

export const driveMenuItemResponseSchema = registry.register(
  "DriveMenuItem",
  z.object({
    id: z.int(),
    name: localizedStringSchema,
    price: z.number(),
    imageUrl: z.string().nullable(),
    isActive: z.boolean(),
    sortOrder: z.int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
