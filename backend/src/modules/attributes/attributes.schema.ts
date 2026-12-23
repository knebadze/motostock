import { z } from "zod";
import { queryBoolean } from "../../lib/query-boolean.js";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";

export const attributeValueTypeSchema = z.enum(["TEXT", "NUMBER", "BOOLEAN", "SELECT"]);
export type AttributeValueTypeInput = z.infer<typeof attributeValueTypeSchema>;

export const createAttributeSchema = registry.register(
  "CreateAttributeInput",
  z.object({
    categoryId: z.int().positive(),
    name: localizedStringSchema.openapi({
      example: { ka: "მასალა", en: "Material", ru: "Материал" },
    }),
    valueType: attributeValueTypeSchema,
    required: z.boolean().optional(),
    unitId: z.int().positive().nullable().optional(),
  }),
);
export type CreateAttributeInput = z.infer<typeof createAttributeSchema>;

export const updateAttributeSchema = registry.register(
  "UpdateAttributeInput",
  createAttributeSchema.partial(),
);
export type UpdateAttributeInput = z.infer<typeof updateAttributeSchema>;

export const attributeIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const attributeListQuerySchema = z.object({
  categoryId: z.coerce.number().int().positive().optional(),
  // With categoryId: also the attributes of its subcategories — the admin
  // shop-filter picker, so a subcategory's attribute can be shown as a
  // filter on the parent page. Send only when true.
  includeDescendants: queryBoolean.optional(),
});
export type AttributeListQuery = z.infer<typeof attributeListQuerySchema>;

const categoryRefSchema = z.object({
  id: z.int(),
  name: localizedStringSchema,
  slug: z.string(),
});

const unitRefSchema = z.object({
  id: z.int(),
  name: localizedStringSchema,
  abbreviation: localizedStringSchema,
});

export const attributeResponseSchema = registry.register(
  "Attribute",
  z.object({
    id: z.int().openapi({ example: 1 }),
    category: categoryRefSchema,
    name: localizedStringSchema,
    valueType: attributeValueTypeSchema,
    required: z.boolean(),
    unit: unitRefSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
