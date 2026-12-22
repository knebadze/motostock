import { ApiError } from "../../lib/ApiError.js";
import type { TextSizeInput } from "../../lib/text-size.js";
import { isReorderPermutation } from "../../lib/reorder.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { categoriesRepository } from "../categories/categories.repository.js";
import { productBrandsRepository } from "../product-brands/product-brands.repository.js";
import { heroSlidesRepository } from "./hero-slides.repository.js";
import { isCollectionLive } from "../collections/collections.service.js";
import { prisma } from "../../config/prisma.js";
import { endOfDayTbilisi, toTbilisiDateOnly } from "../../lib/tbilisi-dates.js";
import type {
  CreateHeroSlideInput,
  HeroSlideTextPositionInput,
  HeroSlideTypeInput,
  HeroSlideVerticalPositionInput,
  ReorderHeroSlidesInput,
  UpdateHeroSlideInput,
} from "./hero-slides.schema.js";

// Slide types whose button carries admin-typed text — CTA's link is also
// admin-typed (buttonLink), DISCOUNT's link is always computed instead (see
// discountCategoryId/discountProductBrandId).
const TYPES_WITH_BUTTON_LABEL = new Set<HeroSlideTypeInput>(["CTA", "DISCOUNT", "COLLECTION"]);
// Types that may carry a button at all: the required ones above, plus
// POSTER, whose button is optional (label + link both set, or neither).
const TYPES_ALLOWING_BUTTON_LABEL = new Set<HeroSlideTypeInput>(["CTA", "DISCOUNT", "POSTER", "COLLECTION"]);
// Types whose button link is admin-typed (DISCOUNT's is always computed).
const TYPES_WITH_BUTTON_LINK = new Set<HeroSlideTypeInput>(["CTA", "POSTER"]);

export type HeroSlideRow = {
  id: number;
  type: HeroSlideTypeInput;
  titleKa: string;
  titleEn: string;
  titleRu: string;
  subtitleKa: string | null;
  subtitleEn: string | null;
  subtitleRu: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  buttonLabelKa: string | null;
  buttonLabelEn: string | null;
  buttonLabelRu: string | null;
  buttonLink: string | null;
  discountCategoryId: number | null;
  discountProductBrandId: number | null;
  discountBulkEvent: {
    id: number;
    targetType: "PRODUCT" | "VEHICLE_LISTING";
    discountPercent: { toString(): string };
    startDate: Date;
    endDate: Date;
  } | null;
  discountPromoCode: {
    id: number;
    code: string;
    domain: "PRODUCT" | "VEHICLE";
    discountPercent: { toString(): string };
    startDate: Date;
    endDate: Date;
    isActive: boolean;
    category: { id: number; nameKa: string; nameEn: string; nameRu: string; slug: string } | null;
    productBrand: { id: number; name: string; slug: string } | null;
  } | null;
  collectionId?: number | null;
  // Absent on rows loaded through another module's include (bulk events,
  // promo codes) — those are never COLLECTION slides.
  collection?: { id: number; slug: string; isActive: boolean; startDate: Date | null; endDate: Date | null } | null;
  textPosition: HeroSlideTextPositionInput;
  titleSize: TextSizeInput;
  subtitleSize: TextSizeInput;
  verticalPosition: HeroSlideVerticalPositionInput;
  textColor: string | null;
  overlayOpacity: number;
  isActive: boolean;
  // Absent on rows loaded through another module's narrower select.
  endDate?: Date | null;
  sortOrder: number;
  clickCount: number;
  createdAt: Date;
  updatedAt: Date;
};

// Exported so bulk-discount-events.service.ts can map the HeroSlide rows its
// own event-linked create/update/upsert calls return, without duplicating
// this shape — same reuse pattern as product-variant-discounts.service.ts's
// exported toDiscountResponse.
// Whether a slide may show to customers right now, on top of the admin's own
// on/off column. A campaign-linked slide (promo code / bulk-discount event)
// only advertises a campaign that's actually running: within its date
// window (not before the start — an event set up months ahead used to go
// live immediately — nor after the end), and for a promo code, only while
// the code itself is switched on (turning a code off left its slide
// advertising a code that no longer works). It also needs a background
// image: these slides are created image-less (a promo code has none of its
// own) and used to go live with an empty background.
// Earliest of the given deadlines as a Tbilisi calendar date, or null.
function earliestEnd(dates: (Date | null | undefined)[]): string | null {
  const present = dates.filter((date): date is Date => date instanceof Date);
  if (present.length === 0) return null;
  return toTbilisiDateOnly(new Date(Math.min(...present.map((date) => date.getTime()))));
}

function isEffectivelyActive(row: HeroSlideRow, now = new Date()): boolean {
  if (!row.isActive) return false;
  if (row.endDate && now > row.endDate) return false;
  const event = row.discountBulkEvent;
  const promo = row.discountPromoCode;
  if (event && (now < event.startDate || now > event.endDate)) return false;
  // A COLLECTION slide only shows while its collection is live (switched
  // on, inside its date window) — and not at all once the link is gone.
  if (row.type === "COLLECTION" && (!row.collection || !isCollectionLive(row.collection, now))) return false;
  if (promo && (!promo.isActive || now < promo.startDate || now > promo.endDate)) return false;
  if ((event || promo) && !row.imageUrl) return false;
  return true;
}

export function toResponse(row: HeroSlideRow) {
  const hasSubtitle = row.subtitleKa != null && row.subtitleEn != null && row.subtitleRu != null;
  const hasButtonLabel =
    row.buttonLabelKa != null && row.buttonLabelEn != null && row.buttonLabelRu != null;

  return {
    id: row.id,
    type: row.type,
    title: { ka: row.titleKa, en: row.titleEn, ru: row.titleRu },
    subtitle: hasSubtitle
      ? { ka: row.subtitleKa as string, en: row.subtitleEn as string, ru: row.subtitleRu as string }
      : null,
    imageUrl: row.imageUrl,
    mobileImageUrl: row.mobileImageUrl,
    buttonLabel: hasButtonLabel
      ? {
          ka: row.buttonLabelKa as string,
          en: row.buttonLabelEn as string,
          ru: row.buttonLabelRu as string,
        }
      : null,
    buttonLink: row.buttonLink,
    discountCategoryId: row.discountCategoryId,
    discountProductBrandId: row.discountProductBrandId,
    bulkDiscountEvent: row.discountBulkEvent
      ? {
          id: row.discountBulkEvent.id,
          targetType: row.discountBulkEvent.targetType,
          discountPercent: Number(row.discountBulkEvent.discountPercent),
          startDate: row.discountBulkEvent.startDate,
          endDate: row.discountBulkEvent.endDate,
        }
      : null,
    promoCode: row.discountPromoCode
      ? {
          id: row.discountPromoCode.id,
          code: row.discountPromoCode.code,
          domain: row.discountPromoCode.domain,
          discountPercent: Number(row.discountPromoCode.discountPercent),
          startDate: row.discountPromoCode.startDate,
          endDate: row.discountPromoCode.endDate,
          isActive: row.discountPromoCode.isActive,
          category: row.discountPromoCode.category
            ? {
                id: row.discountPromoCode.category.id,
                name: {
                  ka: row.discountPromoCode.category.nameKa,
                  en: row.discountPromoCode.category.nameEn,
                  ru: row.discountPromoCode.category.nameRu,
                },
                slug: row.discountPromoCode.category.slug,
              }
            : null,
          productBrand: row.discountPromoCode.productBrand,
        }
      : null,
    collection: row.collection
      ? { id: row.collection.id, slug: row.collection.slug, isLive: isCollectionLive(row.collection) }
      : null,
    endsAt: earliestEnd([row.endDate, row.discountBulkEvent?.endDate, row.discountPromoCode?.endDate, row.collection?.endDate]),
    textPosition: row.textPosition,
    titleSize: row.titleSize,
    subtitleSize: row.subtitleSize,
    verticalPosition: row.verticalPosition,
    textColor: row.textColor,
    overlayOpacity: row.overlayOpacity,
    // The isActive column is the admin's own manual on/off toggle — it knows
    // nothing about a linked campaign's own end date. A campaign-linked
    // slide the admin never bothered to turn off should still stop showing
    // to customers once that campaign ends, so the *effective* isActive
    // reported here also folds in the campaign checks (isEffectivelyActive
    // above) — same "compute from
    // the date window at read time, never a stored/cronned status flag"
    // pattern this codebase already uses for discount rows (see
    // lib/discounts.ts's findActiveDiscount). listHeroSlides below
    // re-filters on this same value for the public (onlyActive) listing,
    // since the repository's own WHERE clause only sees the raw column.
    isActive: isEffectivelyActive(row),
    endDate: row.endDate ? toTbilisiDateOnly(row.endDate) : null,
    sortOrder: row.sortOrder,
    clickCount: row.clickCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function assertButtonLabelPresent(
  buttonLabel: { ka: string; en: string; ru: string } | null | undefined,
) {
  if (!buttonLabel) {
    throw new ApiError(400, "სავალდებულოა ღილაკის ტექსტი (სამივე ენაზე)");
  }
}

function assertButtonLinkPresent(buttonLink: string | null | undefined) {
  if (!buttonLink || !buttonLink.trim()) {
    throw new ApiError(400, "CTA ტიპის სლაიდისთვის სავალდებულოა ღილაკის ბმული");
  }
}

// POSTER's button is optional, but half a button isn't: a label with no link
// (or a link with no label) is rejected rather than silently dropped.
function assertPosterButtonComplete(
  buttonLabel: { ka: string; en: string; ru: string } | null | undefined,
  buttonLink: string | null | undefined,
) {
  const hasLabel = Boolean(buttonLabel);
  const hasLink = Boolean(buttonLink && buttonLink.trim());
  if (hasLabel && !hasLink) {
    throw new ApiError(400, "ღილაკის ჩვენებისთვის სავალდებულოა ღილაკის ბმული");
  }
  if (hasLink && !hasLabel) {
    throw new ApiError(400, "სავალდებულოა ღილაკის ტექსტი (სამივე ენაზე)");
  }
}

async function assertCollectionExists(collectionId: number | null | undefined) {
  if (collectionId == null) {
    throw new ApiError(400, "კოლექციის სლაიდისთვის აირჩიეთ კოლექცია");
  }
  const collection = await prisma.collection.findUnique({ where: { id: collectionId }, select: { id: true } });
  if (!collection) {
    throw new ApiError(400, "მითითებული კოლექცია არ არსებობს");
  }
}

async function assertDiscountTargetsExist(
  categoryId: number | null | undefined,
  productBrandId: number | null | undefined,
) {
  if (categoryId != null) {
    const category = await categoriesRepository.findById(categoryId);
    if (!category) {
      throw new ApiError(400, "მითითებული კატეგორია არ არსებობს");
    }
  }
  if (productBrandId != null) {
    const brand = await productBrandsRepository.findById(productBrandId);
    if (!brand) {
      throw new ApiError(400, "მითითებული ბრენდი არ არსებობს");
    }
  }
}

export async function listHeroSlides(onlyActive?: boolean) {
  const rows = await heroSlidesRepository.findMany(onlyActive);
  const items = rows.map(toResponse);
  // findMany's WHERE only checked the raw isActive column — an event-linked
  // slide whose campaign already ended but was never manually toggled off
  // would still pass it. toResponse's own isActive already folds expiry in,
  // so re-filtering on that here keeps the public (onlyActive) listing
  // honest without touching the DB column at all. The admin's own list
  // (onlyActive omitted) is untouched — it still sees every slide, each one
  // now correctly labeled.
  return onlyActive ? items.filter((item) => item.isActive) : items;
}

export async function getHeroSlide(id: number) {
  const row = await heroSlidesRepository.findById(id);
  if (!row) {
    throw new ApiError(404, "სლაიდი ვერ მოიძებნა");
  }
  return toResponse(row);
}

export async function createHeroSlide(input: CreateHeroSlideInput) {
  if (TYPES_WITH_BUTTON_LABEL.has(input.type)) {
    assertButtonLabelPresent(input.buttonLabel);
  }
  if (input.type === "CTA") {
    assertButtonLinkPresent(input.buttonLink);
  }
  if (input.type === "POSTER") {
    assertPosterButtonComplete(input.buttonLabel, input.buttonLink);
  }
  if (input.type === "COLLECTION") {
    await assertCollectionExists(input.collectionId);
  }
  if (input.type === "DISCOUNT") {
    await assertDiscountTargetsExist(input.discountCategoryId, input.discountProductBrandId);
  }

  const row = await heroSlidesRepository.create({
    type: input.type,
    titleKa: input.title.ka,
    titleEn: input.title.en,
    titleRu: input.title.ru,
    subtitleKa: input.subtitle?.ka ?? null,
    subtitleEn: input.subtitle?.en ?? null,
    subtitleRu: input.subtitle?.ru ?? null,
    buttonLabelKa: TYPES_ALLOWING_BUTTON_LABEL.has(input.type) ? (input.buttonLabel?.ka ?? null) : null,
    buttonLabelEn: TYPES_ALLOWING_BUTTON_LABEL.has(input.type) ? (input.buttonLabel?.en ?? null) : null,
    buttonLabelRu: TYPES_ALLOWING_BUTTON_LABEL.has(input.type) ? (input.buttonLabel?.ru ?? null) : null,
    buttonLink: TYPES_WITH_BUTTON_LINK.has(input.type) ? (input.buttonLink?.trim() || null) : null,
    discountCategoryId: input.type === "DISCOUNT" ? (input.discountCategoryId ?? null) : null,
    discountProductBrandId:
      input.type === "DISCOUNT" ? (input.discountProductBrandId ?? null) : null,
    collectionId: input.type === "COLLECTION" ? (input.collectionId ?? null) : null,
    textPosition: input.textPosition ?? "LEFT",
    titleSize: input.titleSize ?? "AUTO",
    subtitleSize: input.subtitleSize ?? "AUTO",
    verticalPosition: input.verticalPosition ?? "BOTTOM",
    textColor: input.textColor ?? null,
    overlayOpacity: input.overlayOpacity ?? 70,
    isActive: input.isActive ?? true,
    endDate: input.endDate ? endOfDayTbilisi(input.endDate) : null,
  });
  return toResponse(row);
}

export async function updateHeroSlide(id: number, input: UpdateHeroSlideInput) {
  const existing = await heroSlidesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სლაიდი ვერ მოიძებნა");
  }

  const effectiveType = input.type ?? existing.type;

  if (TYPES_WITH_BUTTON_LABEL.has(effectiveType)) {
    const buttonLabel =
      input.buttonLabel !== undefined
        ? input.buttonLabel
        : existing.buttonLabelKa != null
          ? { ka: existing.buttonLabelKa, en: existing.buttonLabelEn as string, ru: existing.buttonLabelRu as string }
          : null;
    assertButtonLabelPresent(buttonLabel);
  }
  if (effectiveType === "CTA") {
    const buttonLink = input.buttonLink !== undefined ? input.buttonLink : existing.buttonLink;
    assertButtonLinkPresent(buttonLink);
  }
  if (effectiveType === "COLLECTION") {
    await assertCollectionExists(input.collectionId !== undefined ? input.collectionId : existing.collectionId);
  }
  if (effectiveType === "POSTER") {
    const buttonLabel =
      input.buttonLabel !== undefined
        ? input.buttonLabel
        : existing.buttonLabelKa != null
          ? { ka: existing.buttonLabelKa, en: existing.buttonLabelEn as string, ru: existing.buttonLabelRu as string }
          : null;
    const buttonLink = input.buttonLink !== undefined ? input.buttonLink : existing.buttonLink;
    assertPosterButtonComplete(buttonLabel, buttonLink);
  }
  if (effectiveType === "DISCOUNT") {
    const discountCategoryId =
      input.discountCategoryId !== undefined ? input.discountCategoryId : existing.discountCategoryId;
    const discountProductBrandId =
      input.discountProductBrandId !== undefined
        ? input.discountProductBrandId
        : existing.discountProductBrandId;
    await assertDiscountTargetsExist(discountCategoryId, discountProductBrandId);
  }

  const row = await heroSlidesRepository.update(id, {
    ...(input.type !== undefined ? { type: input.type } : {}),
    ...(input.title !== undefined
      ? { titleKa: input.title.ka, titleEn: input.title.en, titleRu: input.title.ru }
      : {}),
    ...(input.subtitle !== undefined
      ? {
          subtitleKa: input.subtitle?.ka ?? null,
          subtitleEn: input.subtitle?.en ?? null,
          subtitleRu: input.subtitle?.ru ?? null,
        }
      : {}),
    ...(input.buttonLabel !== undefined
      ? {
          buttonLabelKa: input.buttonLabel?.ka ?? null,
          buttonLabelEn: input.buttonLabel?.en ?? null,
          buttonLabelRu: input.buttonLabel?.ru ?? null,
        }
      : {}),
    ...(input.buttonLink !== undefined ? { buttonLink: input.buttonLink?.trim() || null } : {}),
    ...(input.discountCategoryId !== undefined
      ? { discountCategoryId: input.discountCategoryId }
      : {}),
    ...(input.discountProductBrandId !== undefined
      ? { discountProductBrandId: input.discountProductBrandId }
      : {}),
    ...(input.collectionId !== undefined ? { collectionId: input.collectionId } : {}),
    ...(input.textPosition !== undefined ? { textPosition: input.textPosition } : {}),
    ...(input.titleSize !== undefined ? { titleSize: input.titleSize } : {}),
    ...(input.subtitleSize !== undefined ? { subtitleSize: input.subtitleSize } : {}),
    ...(input.verticalPosition !== undefined ? { verticalPosition: input.verticalPosition } : {}),
    ...(input.textColor !== undefined ? { textColor: input.textColor } : {}),
    ...(input.overlayOpacity !== undefined ? { overlayOpacity: input.overlayOpacity } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    ...(input.endDate !== undefined ? { endDate: input.endDate ? endOfDayTbilisi(input.endDate) : null } : {}),
    // Clear fields that don't belong to the effective type — placed last so
    // they win over the conditional spreads above.
    ...(TYPES_ALLOWING_BUTTON_LABEL.has(effectiveType)
      ? {}
      : { buttonLabelKa: null, buttonLabelEn: null, buttonLabelRu: null }),
    ...(TYPES_WITH_BUTTON_LINK.has(effectiveType) ? {} : { buttonLink: null }),
    ...(effectiveType === "DISCOUNT" ? {} : { discountCategoryId: null, discountProductBrandId: null }),
    ...(effectiveType === "COLLECTION" ? {} : { collectionId: null }),
  });
  return toResponse(row);
}

export async function setHeroSlideImage(id: number, file: Express.Multer.File) {
  const existing = await heroSlidesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სლაიდი ვერ მოიძებნა");
  }

  const imageUrl = await saveUploadedImage("hero-slides", file);
  const row = await heroSlidesRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function setHeroSlideMobileImage(id: number, file: Express.Multer.File) {
  const existing = await heroSlidesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სლაიდი ვერ მოიძებნა");
  }

  const mobileImageUrl = await saveUploadedImage("hero-slides", file);
  const row = await heroSlidesRepository.updateMobileImage(id, mobileImageUrl);
  void deleteUploadedImage(existing.mobileImageUrl);
  return toResponse(row);
}

// Back to "phones use the main image".
export async function removeHeroSlideMobileImage(id: number) {
  const existing = await heroSlidesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სლაიდი ვერ მოიძებნა");
  }

  const row = await heroSlidesRepository.updateMobileImage(id, null);
  void deleteUploadedImage(existing.mobileImageUrl);
  return toResponse(row);
}

// Storefront click on a slide's button. updateMany: an unknown/deleted id
// (a stale tab) is a silent no-op; a switched-off slide isn't counted.
export async function recordHeroSlideClick(id: number) {
  await prisma.heroSlide.updateMany({ where: { id, isActive: true }, data: { clickCount: { increment: 1 } } });
}

export async function reorderHeroSlides(input: ReorderHeroSlidesInput) {
  const existing = await heroSlidesRepository.findMany();
  const existingIds = new Set(existing.map((row) => row.id));

  if (!isReorderPermutation(input.ids, existingIds)) {
    throw new ApiError(400, "მითითებული სლაიდების სია არ ემთხვევა არსებულს");
  }

  await heroSlidesRepository.reorder(input.ids);
  return listHeroSlides();
}

export async function deleteHeroSlide(id: number) {
  const existing = await heroSlidesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სლაიდი ვერ მოიძებნა");
  }

  await heroSlidesRepository.delete(id);
  void deleteUploadedImage(existing.imageUrl);
  void deleteUploadedImage(existing.mobileImageUrl);
}
