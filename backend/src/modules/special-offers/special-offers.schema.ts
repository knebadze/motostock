import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";
import { safeLinkSchema } from "../../lib/safe-link.js";
import { textSizeSchema } from "../../lib/text-size.js";

export const specialOfferLinkTypeSchema = z.enum(["CUSTOM", "COLLECTION", "BULK_EVENT", "PROMO_CODE", "SALE"]);
export type SpecialOfferLinkTypeInput = z.infer<typeof specialOfferLinkTypeSchema>;

const localized = (max: number) =>
  z.object({
    ka: z.string().trim().min(1).max(max),
    en: z.string().trim().min(1).max(max),
    ru: z.string().trim().min(1).max(max),
  });
// #RRGGBB only — dropped straight into CSS on the storefront.
const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((value) => value.toLowerCase());
const optionalId = z.int().positive().nullable().optional();

export const createSpecialOfferSchema = registry.register(
  "CreateSpecialOfferInput",
  z.object({
    title: localized(60).openapi({ example: { ka: "ზამთრის ნაკრები", en: "Winter kit", ru: "Зимний набор" } }),
    // Accent line under the title ("-20%"), optional.
    highlight: localized(40).nullable().optional(),
    buttonLabel: localized(30).openapi({ example: { ka: "ნახვა", en: "View", ru: "Смотреть" } }),
    backgroundColor: colorSchema.optional(),
    titleColor: colorSchema.optional(),
    highlightColor: colorSchema.optional(),
    buttonColor: colorSchema.optional(),
    // Title / highlight size (AUTO = default; the highlight then sizes by length).
    titleSize: textSizeSchema.optional(),
    highlightSize: textSizeSchema.optional(),
    linkType: specialOfferLinkTypeSchema,
    // Only the field(s) matching linkType are kept; the rest are cleared.
    customLink: safeLinkSchema.nullable().optional(),
    collectionId: optionalId,
    bulkDiscountEventId: optionalId,
    promoCodeId: optionalId,
    categoryId: optionalId,
    productBrandId: optionalId,
    // Tbilisi calendar dates — required: every offer is time-limited.
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    isActive: z.boolean().optional(),
  }),
);
export type CreateSpecialOfferInput = z.infer<typeof createSpecialOfferSchema>;

export const updateSpecialOfferSchema = registry.register(
  "UpdateSpecialOfferInput",
  createSpecialOfferSchema.partial(),
);
export type UpdateSpecialOfferInput = z.infer<typeof updateSpecialOfferSchema>;

export const specialOfferIdParamSchema = z.object({ id: z.coerce.number().int().positive() });

export const reorderSpecialOffersSchema = registry.register(
  "ReorderSpecialOffersInput",
  z.object({ ids: z.array(z.int().positive()).min(1) }),
);
export type ReorderSpecialOffersInput = z.infer<typeof reorderSpecialOffersSchema>;

export const specialOfferResponseSchema = registry.register(
  "SpecialOffer",
  z.object({
    id: z.int(),
    title: localizedStringSchema,
    highlight: localizedStringSchema.nullable(),
    buttonLabel: localizedStringSchema,
    imageUrl: z.string().nullable(),
    wideImageUrl: z.string().nullable(),
    backgroundColor: z.string(),
    titleColor: z.string(),
    highlightColor: z.string(),
    buttonColor: z.string(),
    titleSize: textSizeSchema,
    highlightSize: textSizeSchema,
    linkType: specialOfferLinkTypeSchema,
    customLink: z.string().nullable(),
    collectionId: z.int().nullable(),
    bulkDiscountEventId: z.int().nullable(),
    promoCodeId: z.int().nullable(),
    categoryId: z.int().nullable(),
    productBrandId: z.int().nullable(),
    // What the storefront needs to build the button's URL (see
    // buildSpecialOfferHref) — resolved from the link target.
    link: z.object({
      collectionSlug: z.string().nullable(),
      bulkEventTargetType: z.enum(["PRODUCT", "VEHICLE_LISTING"]).nullable(),
      promoCodeDomain: z.enum(["PRODUCT", "VEHICLE"]).nullable(),
      promoCodeCategory: z.object({ id: z.int(), slug: z.string() }).nullable(),
    }),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    // The offer's own endDate, or its linked campaign / promo code /
    // collection's end if that comes first — what the storefront's
    // "ends …" label shows.
    endsAt: z.iso.date(),
    isActive: z.boolean(),
    // isActive, inside its dates and its link target still valid — what
    // the storefront goes by.
    isLive: z.boolean(),
    sortOrder: z.int(),
    clickCount: z.int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
