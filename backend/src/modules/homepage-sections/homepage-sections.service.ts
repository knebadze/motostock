import { ApiError } from "../../lib/ApiError.js";
import { prisma } from "../../config/prisma.js";
import { isUniqueConstraintViolation } from "../../lib/prismaErrors.js";
import { homepageSectionsRepository } from "./homepage-sections.repository.js";
import type { MoveHomepageSectionInput, UpdateHomepageSectionInput } from "./homepage-sections.schema.js";
import type { HomepageSectionType } from "../../generated/prisma/index.js";

type HomepageSectionRow = {
  id: number;
  type: HomepageSectionType;
  titleKa: string;
  titleEn: string;
  titleRu: string;
  isActive: boolean;
  sortOrder: number;
  itemCount: number;
  productItemCount: number | null;
  vehicleItemCount: number | null;
  categoryIds: number[];
  collectionIds: number[];
  createdAt: Date;
  updatedAt: Date;
};

// Defaults used only the first time each row is bootstrapped — after that,
// whatever the admin has saved always wins. itemCount vs.
// productItemCount/vehicleItemCount is set per type right before create
// (see ensureBootstrapped) rather than here, since only the two MIXED types
// use the latter pair.
const DEFAULTS: Record<
  HomepageSectionType,
  { titleKa: string; titleEn: string; titleRu: string; sortOrder: number }
> = {
  DISCOUNTED_PRODUCTS: {
    titleKa: "ფასდაკლებული პროდუქტები",
    titleEn: "Discounted Products",
    titleRu: "Товары со скидкой",
    sortOrder: 0,
  },
  POPULAR_PRODUCTS: {
    titleKa: "პოპულარული პროდუქტები",
    titleEn: "Popular Products",
    titleRu: "Популярные товары",
    sortOrder: 1,
  },
  DISCOUNTED_VEHICLES: {
    titleKa: "ფასდაკლებული ტრანსპორტი",
    titleEn: "Discounted Vehicles",
    titleRu: "Транспорт со скидкой",
    sortOrder: 2,
  },
  POPULAR_VEHICLES: {
    titleKa: "პოპულარული ტრანსპორტი",
    titleEn: "Popular Vehicles",
    titleRu: "Популярный транспорт",
    sortOrder: 3,
  },
  DISCOUNTED_MIXED: {
    titleKa: "ფასდაკლებული პროდუქტები და ტრანსპორტი",
    titleEn: "Discounted Products & Vehicles",
    titleRu: "Товары и транспорт со скидкой",
    sortOrder: 4,
  },
  POPULAR_MIXED: {
    titleKa: "პოპულარული პროდუქტები და ტრანსპორტი",
    titleEn: "Popular Products & Vehicles",
    titleRu: "Популярные товары и транспорт",
    sortOrder: 5,
  },
  FEATURED_MIXED: {
    titleKa: "ახალი პროდუქცია",
    titleEn: "New Arrivals",
    titleRu: "Новые поступления",
    // 10, not the next sequential number — every other type's sortOrder
    // below is already taken (0-9) and renumbering them would just be
    // cosmetic churn; this only sets each row's *initial* position anyway,
    // freely reorderable afterward via the admin's move up/down control.
    sortOrder: 10,
  },
  CATEGORIES: {
    titleKa: "კატეგორიები",
    titleEn: "Categories",
    titleRu: "Категории",
    sortOrder: 6,
  },
  POPULAR_FOR_VEHICLE: {
    titleKa: "პოპულარული თქვენი ტრანსპორტისთვის",
    titleEn: "Popular For Your Vehicle",
    titleRu: "Популярное для вашего транспорта",
    sortOrder: 7,
  },
  RECOMMENDED_FOR_YOU: {
    titleKa: "რეკომენდებული თქვენთვის",
    titleEn: "Recommended For You",
    titleRu: "Рекомендовано для вас",
    sortOrder: 8,
  },
  RECENTLY_VIEWED: {
    titleKa: "ბოლოს ნანახი",
    titleEn: "Recently Viewed",
    titleRu: "Недавно просмотренные",
    sortOrder: 9,
  },
  SEASONAL_PRODUCTS: {
    titleKa: "სეზონური შეთავაზებები",
    titleEn: "Seasonal Picks",
    titleRu: "Сезонные предложения",
    // Next free position (see FEATURED_MIXED's note) — reorderable in admin.
    sortOrder: 11,
  },
  SPECIAL_OFFERS: {
    titleKa: "სპეციალური შეთავაზებები",
    titleEn: "Special Offers",
    titleRu: "Специальные предложения",
    sortOrder: 12,
  },
  NEEDS: {
    titleKa: "შეარჩიე საჭიროების მიხედვით",
    titleEn: "Shop by need",
    titleRu: "Подбор по потребностям",
    sortOrder: 13,
  },
};

const MIXED_TYPES: HomepageSectionType[] = ["DISCOUNTED_MIXED", "POPULAR_MIXED", "FEATURED_MIXED"];

// Derived from DEFAULTS' own keys, not a separate hand-typed list — same
// drift-risk reasoning as email-templates.service.ts's ALL_KEYS (and, before
// that, settings.service.ts's old hand-maintained ALL_SETTING_KEYS).
const ALL_TYPES = Object.keys(DEFAULTS) as HomepageSectionType[];

function toResponse(row: HomepageSectionRow) {
  return {
    id: row.id,
    type: row.type,
    title: { ka: row.titleKa, en: row.titleEn, ru: row.titleRu },
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    itemCount: row.itemCount,
    productItemCount: row.productItemCount,
    vehicleItemCount: row.vehicleItemCount,
    categoryIds: row.categoryIds,
    collectionIds: row.collectionIds,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Singleton-per-type bootstrap — creates the fixed rows (one per
// HomepageSectionType) on first access instead of a seed script, same
// pattern as CompanyInfo's getOrCreateCompanyInfo. Admin never
// creates/deletes these rows directly.
//
// Single findMany() up front instead of one findUnique()-per-type lookup —
// in steady state (the overwhelmingly common case, once every type
// exists) this is one query instead of up to seven sequential round
// trips, which matters here since listPublicHomepageSections runs on
// every guest homepage load. Always checks against the FULL set (not just
// active rows) so a section an admin deactivated is never mistaken for
// "missing" and recreated (which would also crash on the type's unique
// constraint).
async function ensureBootstrapped(): Promise<HomepageSectionRow[]> {
  const rows = await homepageSectionsRepository.findMany();
  const existingTypes = new Set(rows.map((row) => row.type));
  const missingTypes = ALL_TYPES.filter((type) => !existingTypes.has(type));
  if (missingTypes.length === 0) return rows;

  const created = await Promise.all(
    missingTypes.map(async (type) => {
      const defaults = DEFAULTS[type];
      const isMixed = MIXED_TYPES.includes(type);
      try {
        return await homepageSectionsRepository.create({
          type,
          titleKa: defaults.titleKa,
          titleEn: defaults.titleEn,
          titleRu: defaults.titleRu,
          isActive: true,
          sortOrder: defaults.sortOrder,
          itemCount: 10,
          productItemCount: isMixed ? 5 : null,
          vehicleItemCount: isMixed ? 5 : null,
        });
      } catch (error) {
        // Two concurrent requests hitting a fresh DB (e.g. two guests
        // loading the homepage before any row exists yet) can both compute
        // the same missingTypes set and both attempt to create the same
        // type's row before either commits — HomepageSection.type is
        // @unique, so the loser hit a raw, uncaught P2002 here (500)
        // instead of just picking up the winner's row, same class of race
        // already guarded against in company-info.service.ts/terms.
        // service.ts's singleton bootstrap.
        if (isUniqueConstraintViolation(error, "type")) {
          const existing = await homepageSectionsRepository.findByType(type);
          if (existing) return existing;
        }
        throw error;
      }
    }),
  );

  return [...rows, ...created].sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function listHomepageSections() {
  const rows = await ensureBootstrapped();
  return rows.map(toResponse);
}

export async function listPublicHomepageSections() {
  const rows = await ensureBootstrapped();
  return rows.filter((row) => row.isActive).map(toResponse);
}

// The admin's move-up/move-down control used to send two independent PATCH
// requests (one per row) swapping sortOrder client-side — not atomic, so a
// failed second request (network blip, a concurrent edit landing between
// the two) could leave two sections holding the *same* sortOrder, or
// neither holding its intended one. This does the swap as one request,
// backed by one DB transaction (see homepageSectionsRepository.swapSortOrder),
// so it can't be observed or left half-done.
export async function moveHomepageSection(id: number, input: MoveHomepageSectionInput) {
  const rows = await ensureBootstrapped();
  const index = rows.findIndex((row) => row.id === id);
  if (index === -1) {
    throw new ApiError(404, "სექცია ვერ მოიძებნა");
  }

  const targetIndex = input.direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= rows.length) {
    throw new ApiError(400, "სექცია უკვე სიის ბოლოშია", "HOMEPAGE_SECTION_MOVE_OUT_OF_RANGE");
  }

  await homepageSectionsRepository.swapSortOrder(rows[index], rows[targetIndex]);

  const updated = await homepageSectionsRepository.findMany();
  return updated.map(toResponse);
}

export async function updateHomepageSection(id: number, input: UpdateHomepageSectionInput) {
  const existing = await homepageSectionsRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სექცია ვერ მოიძებნა");
  }

  let categoryIds: number[] | undefined;
  if (input.categoryIds !== undefined) {
    if (existing.type !== "CATEGORIES") {
      throw new ApiError(400, "კატეგორიების არჩევა მხოლოდ კატეგორიების სექციისთვისაა");
    }
    categoryIds = [...new Set(input.categoryIds)];
    const found = await prisma.category.count({ where: { id: { in: categoryIds } } });
    if (found !== categoryIds.length) {
      throw new ApiError(400, "მითითებული კატეგორია არ არსებობს");
    }
  }

  let collectionIds: number[] | undefined;
  if (input.collectionIds !== undefined) {
    if (existing.type !== "NEEDS") {
      throw new ApiError(400, "კოლექციების არჩევა მხოლოდ „საჭიროებების“ სექციისთვისაა");
    }
    collectionIds = [...new Set(input.collectionIds)];
    const found = await prisma.collection.count({ where: { id: { in: collectionIds } } });
    if (found !== collectionIds.length) {
      throw new ApiError(400, "მითითებული კოლექცია არ არსებობს");
    }
  }

  const row = await homepageSectionsRepository.update(id, {
    ...(input.title !== undefined
      ? { titleKa: input.title.ka, titleEn: input.title.en, titleRu: input.title.ru }
      : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    ...(input.itemCount !== undefined ? { itemCount: input.itemCount } : {}),
    ...(input.productItemCount !== undefined ? { productItemCount: input.productItemCount } : {}),
    ...(input.vehicleItemCount !== undefined ? { vehicleItemCount: input.vehicleItemCount } : {}),
    ...(categoryIds !== undefined ? { categoryIds } : {}),
    ...(collectionIds !== undefined ? { collectionIds } : {}),
  });
  return toResponse(row);
}
