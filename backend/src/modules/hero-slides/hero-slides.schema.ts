import { z } from "zod";
import { textSizeSchema } from "../../lib/text-size.js";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";
import { safeLinkSchema } from "../../lib/safe-link.js";
import { bulkDiscountEventTargetTypeSchema } from "../bulk-discount-events/bulk-discount-events.schema.js";
import { promoCodeDomainSchema } from "../promo-codes/promo-codes.schema.js";

export const heroSlideTypeSchema = z.enum([
  "CTA",
  "VEHICLE_SEARCH",
  "INFO",
  "CATEGORY_FILTER",
  "DISCOUNT",
  "POSTER",
  "COLLECTION",
]);
export type HeroSlideTypeInput = z.infer<typeof heroSlideTypeSchema>;

export const heroSlideTextPositionSchema = z.enum(["LEFT", "CENTER", "RIGHT"]);
export type HeroSlideTextPositionInput = z.infer<typeof heroSlideTextPositionSchema>;

// #RRGGBB only — it's dropped straight into a CSS color on the storefront.
const textColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((value) => value.toLowerCase());
const overlayOpacitySchema = z.int().min(0).max(100);

export const heroSlideVerticalPositionSchema = z.enum(["TOP", "MIDDLE", "BOTTOM"]);
export type HeroSlideVerticalPositionInput = z.infer<typeof heroSlideVerticalPositionSchema>;

// Character limits keep the slide's text block from overflowing/wrapping
// awkwardly over the background image — enforced here (not just in the
// frontend form) so the constraint holds regardless of client.
const titleFieldSchema = z.object({
  ka: z.string().trim().min(1).max(60),
  en: z.string().trim().min(1).max(60),
  ru: z.string().trim().min(1).max(60),
});
const subtitleFieldSchema = z.object({
  ka: z.string().trim().min(1).max(120),
  en: z.string().trim().min(1).max(120),
  ru: z.string().trim().min(1).max(120),
});
const buttonLabelFieldSchema = z.object({
  ka: z.string().trim().min(1).max(30),
  en: z.string().trim().min(1).max(30),
  ru: z.string().trim().min(1).max(30),
});

export const createHeroSlideSchema = registry.register(
  "CreateHeroSlideInput",
  z.object({
    type: heroSlideTypeSchema,
    title: titleFieldSchema.openapi({
      example: { ka: "მოძებნე ნაწილები შენი ტრანსპორტის მიხედვით", en: "Find parts for your vehicle", ru: "Найдите запчасти для вашей техники" },
    }),
    subtitle: subtitleFieldSchema.nullable().optional(),
    // Required for CTA and DISCOUNT, optional for POSTER (together with
    // buttonLink), ignored/cleared for every other slide type.
    buttonLabel: buttonLabelFieldSchema.nullable().optional(),
    // CTA (required) and POSTER (optional) — free-typed link. DISCOUNT's
    // link is always computed, never stored here.
    buttonLink: safeLinkSchema.nullable().optional(),
    // DISCOUNT-only — both optional; neither set means "general discount
    // page" (/shop?onSale=true).
    discountCategoryId: z.int().positive().nullable().optional(),
    discountProductBrandId: z.int().positive().nullable().optional(),
    // COLLECTION-only (required there) — the button links to its page.
    collectionId: z.int().positive().nullable().optional(),
    textPosition: heroSlideTextPositionSchema.optional(),
    // Title / subtitle size (AUTO = default).
    titleSize: textSizeSchema.optional(),
    subtitleSize: textSizeSchema.optional(),
    verticalPosition: heroSlideVerticalPositionSchema.optional(),
    // null = default white text.
    textColor: textColorSchema.nullable().optional().openapi({ example: "#ffdc00" }),
    // Dark overlay strength over the image, 0 (none) – 100 (strongest).
    overlayOpacity: overlayOpacitySchema.optional().openapi({ example: 70 }),
    isActive: z.boolean().optional(),
    // Optional last day (YYYY-MM-DD, Tbilisi); null = no end.
    endDate: z.iso.date().nullable().optional(),
  }),
);
export type CreateHeroSlideInput = z.infer<typeof createHeroSlideSchema>;

export const updateHeroSlideSchema = registry.register(
  "UpdateHeroSlideInput",
  createHeroSlideSchema.partial(),
);
export type UpdateHeroSlideInput = z.infer<typeof updateHeroSlideSchema>;

export const heroSlideIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const reorderHeroSlidesSchema = registry.register(
  "ReorderHeroSlidesInput",
  z.object({
    ids: z.array(z.int().positive()).min(1),
  }),
);
export type ReorderHeroSlidesInput = z.infer<typeof reorderHeroSlidesSchema>;

export const heroSlideResponseSchema = registry.register(
  "HeroSlide",
  z.object({
    id: z.int().openapi({ example: 1 }),
    type: heroSlideTypeSchema,
    title: localizedStringSchema,
    subtitle: localizedStringSchema.nullable(),
    imageUrl: z.string().nullable(),
    // Phone-only image; null = phones use imageUrl.
    mobileImageUrl: z.string().nullable(),
    buttonLabel: localizedStringSchema.nullable(),
    buttonLink: z.string().nullable(),
    discountCategoryId: z.int().nullable(),
    discountProductBrandId: z.int().nullable(),
    bulkDiscountEvent: z
      .object({
        id: z.int(),
        targetType: bulkDiscountEventTargetTypeSchema,
        discountPercent: z.number(),
        startDate: z.iso.date(),
        endDate: z.iso.date(),
      })
      .nullable(),
    promoCode: z
      .object({
        id: z.int(),
        code: z.string(),
        domain: promoCodeDomainSchema,
        discountPercent: z.number(),
        startDate: z.iso.date(),
        endDate: z.iso.date(),
        isActive: z.boolean(),
        // The code's own scope — null means "applies to everything in its
        // domain" (see promo-code.prisma). Used both to build a correctly
        // scoped (non-onSale) shop link and to show the scope as text on the
        // storefront slide (see HeroSlider.tsx).
        category: z.object({ id: z.int(), name: localizedStringSchema, slug: z.string() }).nullable(),
        productBrand: z.object({ id: z.int(), name: z.string(), slug: z.string() }).nullable(),
      })
      .nullable(),
    // COLLECTION slides: the linked collection (button → /collections/{slug}).
    collection: z.object({ id: z.int(), slug: z.string(), isLive: z.boolean() }).nullable(),
    // Last day (Tbilisi) the slide can show: the earliest end among its
    // linked campaign / promo code / collection; null = no deadline. The
    // storefront shows it as "ends …" / "N days left".
    endsAt: z.iso.date().nullable(),
    textPosition: heroSlideTextPositionSchema,
    titleSize: textSizeSchema,
    subtitleSize: textSizeSchema,
    verticalPosition: heroSlideVerticalPositionSchema,
    textColor: z.string().nullable(),
    overlayOpacity: z.int(),
    isActive: z.boolean(),
    // The slide's own optional last day (see endsAt for the combined one).
    endDate: z.iso.date().nullable(),
    sortOrder: z.int(),
    clickCount: z.int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
