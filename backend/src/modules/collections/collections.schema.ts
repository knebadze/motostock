import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";

// Same shape as categories' slug — it becomes /collections/{slug}.
const slugField = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "მხოლოდ პატარა ლათინური ასოები, ციფრები და დეფისი")
  .openapi({ example: "alpinestars-new-collection" });

const localizedNameField = z.object({
  ka: z.string().trim().min(1).max(120),
  en: z.string().trim().min(1).max(120),
  ru: z.string().trim().min(1).max(120),
});
const localizedDescriptionField = z.object({
  ka: z.string().trim().min(1).max(1000),
  en: z.string().trim().min(1).max(1000),
  ru: z.string().trim().min(1).max(1000),
});
const idList = (max: number) => z.array(z.int().positive()).max(max);

// The membership rules on their own — shared by create/update and the
// admin form's live "how many products match" preview.
export const collectionRulesSchema = registry.register(
  "CollectionRulesInput",
  z.object({
    // Rule rows: in this category (or its descendants), only of brandIds
    // when given (empty = every brand). Rows are alternatives (OR).
    categories: z
      .array(z.object({ categoryId: z.int().positive(), brandIds: idList(100).optional() }))
      .max(100)
      .optional(),
    // Rule: these brands in every category (also an alternative to the rows).
    brandIds: idList(100).optional(),
    // Rule: created on/after this Tbilisi calendar date ("new collection").
    newSince: z.iso.date().nullable().optional(),
    // Hand-picked members, on top of whatever the rules match.
    productIds: idList(1000).optional(),
    // Rule: only products on sale right now. Alone = every discounted product.
    onSaleOnly: z.boolean().optional(),
  }),
);
export type CollectionRulesInput = z.infer<typeof collectionRulesSchema>;

export const createCollectionSchema = registry.register(
  "CreateCollectionInput",
  collectionRulesSchema.extend({
    slug: slugField,
    name: localizedNameField.openapi({
      example: { ka: "Alpinestars-ის ახალი კოლექცია", en: "New Alpinestars collection", ru: "Новая коллекция Alpinestars" },
    }),
    description: localizedDescriptionField.nullable().optional(),
    // A YouTube link for the page's video button (watch / youtu.be /
    // shorts / embed); null or "" = no video.
    youtubeUrl: z.string().trim().max(300).nullable().optional(),
    // Tbilisi calendar dates, both optional (open-ended either way).
    startDate: z.iso.date().nullable().optional(),
    endDate: z.iso.date().nullable().optional(),
    isActive: z.boolean().optional(),
    // Highlighted header link with the collection's name while it's live
    // (one collection at a time — see the Collection model).
    showInHeader: z.boolean().optional(),
    headerColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .transform((value) => value.toLowerCase())
      .nullable()
      .optional(),
  }),
);
export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;

export const updateCollectionSchema = registry.register("UpdateCollectionInput", createCollectionSchema.partial());
export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>;

export const collectionIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const collectionSlugParamSchema = z.object({
  slug: z.string().min(1).max(120),
});

export const collectionResponseSchema = registry.register(
  "Collection",
  z.object({
    id: z.int(),
    slug: z.string(),
    name: localizedStringSchema,
    description: localizedStringSchema.nullable(),
    imageUrl: z.string().nullable(),
    mobileImageUrl: z.string().nullable(),
    youtubeUrl: z.string().nullable(),
    startDate: z.iso.date().nullable(),
    endDate: z.iso.date().nullable(),
    newSince: z.iso.date().nullable(),
    onSaleOnly: z.boolean(),
    showInHeader: z.boolean(),
    headerColor: z.string().nullable(),
    isActive: z.boolean(),
    // isActive AND today inside [startDate, endDate] — what the storefront
    // page and the COLLECTION slide actually go by.
    isLive: z.boolean(),
    categories: z.array(z.object({ categoryId: z.int(), brandIds: z.array(z.int()) })),
    brandIds: z.array(z.int()),
    // Hand-picked members, with a label for the admin picker's chips.
    products: z.array(z.object({ id: z.int(), name: z.string() })),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);

// The storefront page's data — only ever the live collection's own fields.
export const publicCollectionResponseSchema = registry.register(
  "PublicCollection",
  z.object({
    id: z.int(),
    slug: z.string(),
    name: localizedStringSchema,
    description: localizedStringSchema.nullable(),
    imageUrl: z.string().nullable(),
    mobileImageUrl: z.string().nullable(),
    // For the page's video pop-up (an embed of this id); null = no video.
    youtubeVideoId: z.string().nullable(),
    endDate: z.iso.date().nullable(),
  }),
);

// GET /collections/public/header — the header's highlighted link, or null.
export const collectionHeaderLinkResponseSchema = registry.register(
  "CollectionHeaderLink",
  z.object({ slug: z.string(), name: localizedStringSchema, color: z.string().nullable() }),
);

// GET /collections/public/cards?ids=… — the homepage NEEDS section's cards.
export const collectionCardsQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => [...new Set(value.split(",").map(Number))])
    .pipe(z.array(z.int().positive()).min(1).max(30)),
});

export const collectionCardResponseSchema = registry.register(
  "CollectionCard",
  z.object({
    id: z.int(),
    slug: z.string(),
    name: localizedStringSchema,
    imageUrl: z.string().nullable(),
    mobileImageUrl: z.string().nullable(),
  }),
);
