import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/ApiError.js";
import { isReorderPermutation } from "../../lib/reorder.js";
import { withNextSortOrderLock } from "../../lib/sortOrder.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { endOfDayTbilisi, startOfDayTbilisi, toTbilisiDateOnly } from "../../lib/tbilisi-dates.js";
import type { Prisma } from "../../generated/prisma/index.js";
import { isCollectionLive } from "../collections/collections.service.js";
import type {
  CreateSpecialOfferInput,
  ReorderSpecialOffersInput,
  SpecialOfferLinkTypeInput,
  UpdateSpecialOfferInput,
} from "./special-offers.schema.js";

const NOT_FOUND = "შეთავაზება ვერ მოიძებნა";

const include = {
  collection: { select: { slug: true, isActive: true, startDate: true, endDate: true } },
  bulkDiscountEvent: { select: { targetType: true, startDate: true, endDate: true } },
  promoCode: {
    select: { domain: true, isActive: true, startDate: true, endDate: true, category: { select: { id: true, slug: true } } },
  },
} as const satisfies Prisma.SpecialOfferInclude;

type SpecialOfferRow = Prisma.SpecialOfferGetPayload<{ include: typeof include }>;

// Showing right now: switched on, inside its dates, and its link target
// still leads somewhere real (a collection that's live, a campaign that's
// running) — an offer never advertises a dead end.
function isOfferLive(row: SpecialOfferRow, now = new Date()): boolean {
  if (!row.isActive || now < row.startDate || now > row.endDate) return false;
  switch (row.linkType) {
    case "CUSTOM":
      return Boolean(row.customLink);
    case "COLLECTION":
      return row.collection != null && isCollectionLive(row.collection, now);
    case "BULK_EVENT":
      return row.bulkDiscountEvent != null && now >= row.bulkDiscountEvent.startDate && now <= row.bulkDiscountEvent.endDate;
    case "PROMO_CODE":
      return (
        row.promoCode != null &&
        row.promoCode.isActive &&
        now >= row.promoCode.startDate &&
        now <= row.promoCode.endDate
      );
    case "SALE":
      return true;
  }
}

function toResponse(row: SpecialOfferRow) {
  return {
    id: row.id,
    title: { ka: row.titleKa, en: row.titleEn, ru: row.titleRu },
    highlight:
      row.highlightKa != null ? { ka: row.highlightKa, en: row.highlightEn ?? "", ru: row.highlightRu ?? "" } : null,
    buttonLabel: { ka: row.buttonLabelKa, en: row.buttonLabelEn, ru: row.buttonLabelRu },
    imageUrl: row.imageUrl,
    wideImageUrl: row.wideImageUrl,
    backgroundColor: row.backgroundColor,
    titleColor: row.titleColor,
    highlightColor: row.highlightColor,
    buttonColor: row.buttonColor,
    titleSize: row.titleSize,
    highlightSize: row.highlightSize,
    linkType: row.linkType,
    customLink: row.customLink,
    collectionId: row.collectionId,
    bulkDiscountEventId: row.bulkDiscountEventId,
    promoCodeId: row.promoCodeId,
    categoryId: row.categoryId,
    productBrandId: row.productBrandId,
    link: {
      collectionSlug: row.collection?.slug ?? null,
      bulkEventTargetType: row.bulkDiscountEvent?.targetType ?? null,
      promoCodeDomain: row.promoCode?.domain ?? null,
      promoCodeCategory: row.promoCode?.category ?? null,
    },
    startDate: toTbilisiDateOnly(row.startDate),
    endDate: toTbilisiDateOnly(row.endDate),
    endsAt: toTbilisiDateOnly(
      new Date(
        Math.min(
          ...[row.endDate, row.collection?.endDate, row.bulkDiscountEvent?.endDate, row.promoCode?.endDate]
            .filter((date): date is Date => date instanceof Date)
            .map((date) => date.getTime()),
        ),
      ),
    ),
    isActive: row.isActive,
    isLive: isOfferLive(row),
    sortOrder: row.sortOrder,
    clickCount: row.clickCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type LinkFields = {
  customLink: string | null;
  collectionId: number | null;
  bulkDiscountEventId: number | null;
  promoCodeId: number | null;
  categoryId: number | null;
  productBrandId: number | null;
};

// Keeps only the target(s) matching linkType (the rest cleared) and checks
// the required one is there and exists.
async function resolveLinkFields(linkType: SpecialOfferLinkTypeInput, input: Partial<LinkFields>): Promise<LinkFields> {
  const fields: LinkFields = {
    customLink: null,
    collectionId: null,
    bulkDiscountEventId: null,
    promoCodeId: null,
    categoryId: null,
    productBrandId: null,
  };
  const exists = async (found: unknown, message: string) => {
    if (!found) throw new ApiError(400, message);
  };
  switch (linkType) {
    case "CUSTOM":
      if (!input.customLink?.trim()) throw new ApiError(400, "შეავსეთ ღილაკის ბმული");
      fields.customLink = input.customLink.trim();
      break;
    case "COLLECTION":
      if (input.collectionId == null) throw new ApiError(400, "აირჩიეთ კოლექცია");
      await exists(await prisma.collection.findUnique({ where: { id: input.collectionId }, select: { id: true } }), "მითითებული კოლექცია არ არსებობს");
      fields.collectionId = input.collectionId;
      break;
    case "BULK_EVENT":
      if (input.bulkDiscountEventId == null) throw new ApiError(400, "აირჩიეთ ფასდაკლების ივენთი");
      await exists(
        await prisma.bulkDiscountEvent.findUnique({ where: { id: input.bulkDiscountEventId }, select: { id: true } }),
        "მითითებული ივენთი არ არსებობს",
      );
      fields.bulkDiscountEventId = input.bulkDiscountEventId;
      break;
    case "PROMO_CODE":
      if (input.promoCodeId == null) throw new ApiError(400, "აირჩიეთ პრომოკოდი");
      await exists(await prisma.promoCode.findUnique({ where: { id: input.promoCodeId }, select: { id: true } }), "მითითებული პრომოკოდი არ არსებობს");
      fields.promoCodeId = input.promoCodeId;
      break;
    case "SALE":
      if (input.categoryId != null) {
        await exists(await prisma.category.findUnique({ where: { id: input.categoryId }, select: { id: true } }), "მითითებული კატეგორია არ არსებობს");
        fields.categoryId = input.categoryId;
      }
      if (input.productBrandId != null) {
        await exists(
          await prisma.productBrand.findUnique({ where: { id: input.productBrandId }, select: { id: true } }),
          "მითითებული ბრენდი არ არსებობს",
        );
        fields.productBrandId = input.productBrandId;
      }
      break;
  }
  return fields;
}

function assertDateOrder(startDate: string, endDate: string) {
  if (startDate > endDate) throw new ApiError(400, "დასრულების თარიღი დაწყების თარიღზე ადრე ვერ იქნება");
}

export async function listSpecialOffers() {
  const rows = await prisma.specialOffer.findMany({ include, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rows.map(toResponse);
}

// Homepage SPECIAL_OFFERS section: live offers in admin order, capped by
// the section's itemCount.
export async function listLiveSpecialOffers(limit?: number) {
  const now = new Date();
  const rows = await prisma.specialOffer.findMany({
    where: { isActive: true, startDate: { lte: now }, endDate: { gte: now } },
    include,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const live = rows.filter((row) => isOfferLive(row, now)).map(toResponse);
  return limit != null ? live.slice(0, limit) : live;
}

export async function createSpecialOffer(input: CreateSpecialOfferInput) {
  assertDateOrder(input.startDate, input.endDate);
  const link = await resolveLinkFields(input.linkType, input);
  const row = await withNextSortOrderLock("SpecialOffer", async (tx) => {
    const { _max } = await tx.specialOffer.aggregate({ _max: { sortOrder: true } });
    return tx.specialOffer.create({
      data: {
        titleKa: input.title.ka,
        titleEn: input.title.en,
        titleRu: input.title.ru,
        highlightKa: input.highlight?.ka ?? null,
        highlightEn: input.highlight?.en ?? null,
        highlightRu: input.highlight?.ru ?? null,
        buttonLabelKa: input.buttonLabel.ka,
        buttonLabelEn: input.buttonLabel.en,
        buttonLabelRu: input.buttonLabel.ru,
        ...(input.backgroundColor ? { backgroundColor: input.backgroundColor } : {}),
        ...(input.titleColor ? { titleColor: input.titleColor } : {}),
        ...(input.highlightColor ? { highlightColor: input.highlightColor } : {}),
        ...(input.buttonColor ? { buttonColor: input.buttonColor } : {}),
        ...(input.titleSize ? { titleSize: input.titleSize } : {}),
        ...(input.highlightSize ? { highlightSize: input.highlightSize } : {}),
        linkType: input.linkType,
        ...link,
        startDate: startOfDayTbilisi(input.startDate),
        endDate: endOfDayTbilisi(input.endDate),
        isActive: input.isActive ?? true,
        sortOrder: (_max.sortOrder ?? -1) + 1,
      },
      include,
    });
  });
  return toResponse(row);
}

export async function updateSpecialOffer(id: number, input: UpdateSpecialOfferInput) {
  const existing = await prisma.specialOffer.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, NOT_FOUND);

  assertDateOrder(input.startDate ?? toTbilisiDateOnly(existing.startDate), input.endDate ?? toTbilisiDateOnly(existing.endDate));
  const linkType = input.linkType ?? existing.linkType;
  const pick = <K extends keyof LinkFields>(key: K) => (input[key] !== undefined ? input[key] : existing[key]);
  const link = await resolveLinkFields(linkType, {
    customLink: pick("customLink"),
    collectionId: pick("collectionId"),
    bulkDiscountEventId: pick("bulkDiscountEventId"),
    promoCodeId: pick("promoCodeId"),
    categoryId: pick("categoryId"),
    productBrandId: pick("productBrandId"),
  });

  const row = await prisma.specialOffer.update({
    where: { id },
    data: {
      ...(input.title ? { titleKa: input.title.ka, titleEn: input.title.en, titleRu: input.title.ru } : {}),
      ...(input.highlight !== undefined
        ? {
            highlightKa: input.highlight?.ka ?? null,
            highlightEn: input.highlight?.en ?? null,
            highlightRu: input.highlight?.ru ?? null,
          }
        : {}),
      ...(input.buttonLabel
        ? { buttonLabelKa: input.buttonLabel.ka, buttonLabelEn: input.buttonLabel.en, buttonLabelRu: input.buttonLabel.ru }
        : {}),
      ...(input.backgroundColor ? { backgroundColor: input.backgroundColor } : {}),
      ...(input.titleColor ? { titleColor: input.titleColor } : {}),
      ...(input.highlightColor ? { highlightColor: input.highlightColor } : {}),
      ...(input.buttonColor ? { buttonColor: input.buttonColor } : {}),
      ...(input.titleSize ? { titleSize: input.titleSize } : {}),
      ...(input.highlightSize ? { highlightSize: input.highlightSize } : {}),
      linkType,
      ...link,
      ...(input.startDate ? { startDate: startOfDayTbilisi(input.startDate) } : {}),
      ...(input.endDate ? { endDate: endOfDayTbilisi(input.endDate) } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include,
  });
  return toResponse(row);
}

export async function setSpecialOfferImage(id: number, kind: "card" | "wide", file: Express.Multer.File) {
  const existing = await prisma.specialOffer.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, NOT_FOUND);
  const url = await saveUploadedImage("special-offers", file);
  const row = await prisma.specialOffer.update({
    where: { id },
    data: kind === "card" ? { imageUrl: url } : { wideImageUrl: url },
    include,
  });
  void deleteUploadedImage(kind === "card" ? existing.imageUrl : existing.wideImageUrl);
  return toResponse(row);
}

export async function reorderSpecialOffers(input: ReorderSpecialOffersInput) {
  const existing = await prisma.specialOffer.findMany({ select: { id: true } });
  if (!isReorderPermutation(input.ids, new Set(existing.map((row) => row.id)))) {
    throw new ApiError(400, "მითითებული სია არ ემთხვევა არსებულს");
  }
  await prisma.$transaction(
    input.ids.map((id, index) => prisma.specialOffer.update({ where: { id }, data: { sortOrder: index } })),
  );
  return listSpecialOffers();
}

// Storefront click on a live offer. updateMany so an unknown/deleted id is
// a silent no-op (a stale tab clicking an offer pruned meanwhile) rather
// than an error the visitor would never see anyway.
export async function recordSpecialOfferClick(id: number) {
  const now = new Date();
  await prisma.specialOffer.updateMany({
    where: { id, isActive: true, startDate: { lte: now }, endDate: { gte: now } },
    data: { clickCount: { increment: 1 } },
  });
}

async function deleteRowWithImages(id: number) {
  const row = await prisma.specialOffer.delete({ where: { id } });
  void deleteUploadedImage(row.imageUrl);
  void deleteUploadedImage(row.wideImageUrl);
}

export async function deleteSpecialOffer(id: number) {
  const existing = await prisma.specialOffer.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new ApiError(404, NOT_FOUND);
  await deleteRowWithImages(id);
}

// DAILY_PRUNE_EXPIRED_SPECIAL_OFFERS: an offer past its endDate is deleted
// (it already stopped showing at endDate — see listLiveSpecialOffers).
export async function pruneExpiredSpecialOffers(now = new Date()): Promise<number> {
  const expired = await prisma.specialOffer.findMany({ where: { endDate: { lt: now } }, select: { id: true } });
  for (const { id } of expired) await deleteRowWithImages(id);
  return expired.length;
}
