import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";

const nameFieldSchema = z.object({
  ka: z.string().trim().min(1).max(80),
  en: z.string().trim().min(1).max(80),
  ru: z.string().trim().min(1).max(80),
});

// Short optional line under the name (e.g. "ორიგინალი და ანალოგი").
const descriptionFieldSchema = z.object({
  ka: z.string().trim().max(200),
  en: z.string().trim().max(200),
  ru: z.string().trim().max(200),
});

export const createSpecialOrderItemSchema = registry.register(
  "CreateSpecialOrderItemInput",
  z.object({
    name: nameFieldSchema.openapi({ example: { ka: "სათადარიგო ნაწილები", en: "Spare parts", ru: "Запчасти" } }),
    description: descriptionFieldSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  }),
);
export type CreateSpecialOrderItemInput = z.infer<typeof createSpecialOrderItemSchema>;

export const updateSpecialOrderItemSchema = registry.register(
  "UpdateSpecialOrderItemInput",
  createSpecialOrderItemSchema.partial(),
);
export type UpdateSpecialOrderItemInput = z.infer<typeof updateSpecialOrderItemSchema>;

export const specialOrderItemIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const reorderSpecialOrderItemsSchema = registry.register(
  "ReorderSpecialOrderItemsInput",
  z.object({ ids: z.array(z.int().positive()).min(1).max(500) }),
);
export type ReorderSpecialOrderItemsInput = z.infer<typeof reorderSpecialOrderItemsSchema>;

export const specialOrderItemResponseSchema = registry.register(
  "SpecialOrderItem",
  z.object({
    id: z.int(),
    name: localizedStringSchema,
    description: localizedStringSchema.nullable(),
    imageUrl: z.string().nullable(),
    isActive: z.boolean(),
    sortOrder: z.int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
