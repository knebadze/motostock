import { ApiError } from "../../lib/ApiError.js";
import { UNPAGINATED_LIST_MAX } from "../products/products.service.js";
import { cache } from "../../lib/cache.js";
import { findActiveDiscount, findDiscountAtOrAbovePrice } from "../../lib/discounts.js";
import { invalidateCategoryItemCounts } from "../categories/categories.service.js";
import { isForeignKeyViolation } from "../../lib/prismaErrors.js";
import { resolvePage } from "../../lib/pagination.js";
import { deleteUploadedImage } from "../../lib/storage.js";
import { resolveCategoryAndDescendantIds } from "../categories/categories.service.js";
import { vehicleCatalogRepository } from "../vehicle-catalog/vehicle-catalog.repository.js";
import { getLookupDelegate } from "../lookups/lookups.registry.js";
import { lookupsRepository } from "../lookups/lookups.repository.js";
import {
  getHomepageCacheTtlMinutes,
  getUsdToGelRate,
  getUsdToGelRateUpdatedAt,
} from "../settings/settings.service.js";
import {
  toDiscountResponse,
  type DiscountRow,
} from "../vehicle-listing-discounts/vehicle-listing-discounts.service.js";
import { toImageResponse } from "../vehicle-listing-images/vehicle-listing-images.service.js";
import { vehicleListingRepository } from "./vehicle-listing.repository.js";
import type {
  CreateVehicleListingInput,
  UpdateVehicleListingInput,
  VehicleListingListQuery,
} from "./vehicle-listing.schema.js";

type NamedRefRow = { id: number; nameKa: string; nameEn: string; nameRu: string; slug: string };
type BrandModelRefRow = { id: number; name: string; slug: string };
type LookupRow = { id: number; key: string; nameKa: string; nameEn: string; nameRu: string };
type ImageRow = { id: number; imageUrl: string; position: number };

type VehicleListingRow = {
  id: number;
  vehicleCatalog: {
    id: number;
    brand: BrandModelRefRow;
    model: BrandModelRefRow & { category: NamedRefRow };
    variant: string;
    yearFrom: number | null;
    yearTo: number | null;
    engineVolumeCc: number | null;
    enginePowerHp: number | null;
    cylinderCount: number | null;
    gearCount: number | null;
    seatCount: number | null;
    weightKg: number | null;
    seatHeightMm: number | null;
    fuelTankLiters: { toString(): string } | null;
    oilCapacityLiters: { toString(): string } | null;
    topSpeedKmh: number | null;
    hasAbs: boolean | null;
    fuelType: LookupRow | null;
    transmissionType: LookupRow | null;
    coolingType: LookupRow | null;
    finalDriveType: LookupRow | null;
    driveType: LookupRow | null;
    startType: LookupRow | null;
    powertrainType: LookupRow | null;
    motorPowerWatt: number | null;
    batteryCapacityWh: number | null;
    rangeKm: number | null;
    chargingTimeMinutes: number | null;
    hasLockingDifferential: boolean | null;
    descriptionKa: string | null;
    descriptionEn: string | null;
    descriptionRu: string | null;
    imageUrl: string | null;
  };
  condition: LookupRow;
  status: LookupRow;
  color: LookupRow;
  year: number;
  mileageKm: number | null;
  warrantyValue: number | null;
  warrantyUnit: "YEAR" | "MONTH" | null;
  isActive: boolean;
  priceCurrency: "GEL" | "USD";
  price: { toString(): string };
  stockQuantity: number;
  descriptionKa: string | null;
  descriptionEn: string | null;
  descriptionRu: string | null;
  images: ImageRow[];
  discounts: DiscountRow[];
  viewCount: number;
  isFeaturedOnHomepage: boolean;
  isCustomsCleared: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toNamedRef(row: NamedRefRow) {
  return { id: row.id, name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu }, slug: row.slug };
}

// Rows fetched via vehicleListingRepository's adminListInclude (the admin
// list, and — since the storefront browse/search N+1 fix below — every
// customer-facing list/carousel path too) drop the 7 VehicleCatalog
// spec-lookup joins entirely. Null-filled right after the fetch purely to
// satisfy toVehicleListingResponse's shape — no card (admin table row or
// storefront ProductCard-equivalent) ever renders these; only the single-
// item detail page (vehicleListingRepository.findById, still the full
// include) actually reads them.
function nullFillVehicleCatalogSpecs<T extends { vehicleCatalog: object }>(
  row: T,
): T & {
  vehicleCatalog: T["vehicleCatalog"] & {
    fuelType: null;
    transmissionType: null;
    coolingType: null;
    finalDriveType: null;
    driveType: null;
    startType: null;
    powertrainType: null;
  };
} {
  return {
    ...row,
    vehicleCatalog: {
      ...row.vehicleCatalog,
      fuelType: null,
      transmissionType: null,
      coolingType: null,
      finalDriveType: null,
      driveType: null,
      startType: null,
      powertrainType: null,
    },
  };
}

export function toVehicleListingResponse(row: VehicleListingRow) {
  const activeDiscount = findActiveDiscount(row.discounts);

  return {
    id: row.id,
    vehicleCatalog: {
      id: row.vehicleCatalog.id,
      category: toNamedRef(row.vehicleCatalog.model.category),
      brand: { id: row.vehicleCatalog.brand.id, name: row.vehicleCatalog.brand.name, slug: row.vehicleCatalog.brand.slug },
      model: { id: row.vehicleCatalog.model.id, name: row.vehicleCatalog.model.name, slug: row.vehicleCatalog.model.slug },
      variant: row.vehicleCatalog.variant,
      yearFrom: row.vehicleCatalog.yearFrom,
      yearTo: row.vehicleCatalog.yearTo,
      engineVolumeCc: row.vehicleCatalog.engineVolumeCc,
      enginePowerHp: row.vehicleCatalog.enginePowerHp,
      cylinderCount: row.vehicleCatalog.cylinderCount,
      gearCount: row.vehicleCatalog.gearCount,
      seatCount: row.vehicleCatalog.seatCount,
      weightKg: row.vehicleCatalog.weightKg,
      seatHeightMm: row.vehicleCatalog.seatHeightMm,
      fuelTankLiters:
        row.vehicleCatalog.fuelTankLiters != null ? Number(row.vehicleCatalog.fuelTankLiters) : null,
      oilCapacityLiters:
        row.vehicleCatalog.oilCapacityLiters != null ? Number(row.vehicleCatalog.oilCapacityLiters) : null,
      topSpeedKmh: row.vehicleCatalog.topSpeedKmh,
      hasAbs: row.vehicleCatalog.hasAbs,
      fuelType: row.vehicleCatalog.fuelType,
      transmissionType: row.vehicleCatalog.transmissionType,
      coolingType: row.vehicleCatalog.coolingType,
      finalDriveType: row.vehicleCatalog.finalDriveType,
      driveType: row.vehicleCatalog.driveType,
      startType: row.vehicleCatalog.startType,
      powertrainType: row.vehicleCatalog.powertrainType,
      motorPowerWatt: row.vehicleCatalog.motorPowerWatt,
      batteryCapacityWh: row.vehicleCatalog.batteryCapacityWh,
      rangeKm: row.vehicleCatalog.rangeKm,
      chargingTimeMinutes: row.vehicleCatalog.chargingTimeMinutes,
      hasLockingDifferential: row.vehicleCatalog.hasLockingDifferential,
      descriptionKa: row.vehicleCatalog.descriptionKa,
      descriptionEn: row.vehicleCatalog.descriptionEn,
      descriptionRu: row.vehicleCatalog.descriptionRu,
      imageUrl: row.vehicleCatalog.imageUrl,
    },
    condition: row.condition,
    status: row.status,
    color: row.color,
    year: row.year,
    mileageKm: row.mileageKm,
    warrantyValue: row.warrantyValue,
    warrantyUnit: row.warrantyUnit,
    isActive: row.isActive,
    priceCurrency: row.priceCurrency,
    price: Number(row.price),
    stockQuantity: row.stockQuantity,
    descriptionKa: row.descriptionKa,
    descriptionEn: row.descriptionEn,
    descriptionRu: row.descriptionRu,
    images: row.images.map(toImageResponse),
    discounts: row.discounts.map(toDiscountResponse),
    activeDiscount: activeDiscount ? { discountPrice: Number(activeDiscount.discountPrice) } : null,
    viewCount: row.viewCount,
    isFeaturedOnHomepage: row.isFeaturedOnHomepage,
    isCustomsCleared: row.isCustomsCleared,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function formatYearRange(yearFrom: number | null, yearTo: number | null) {
  if (yearFrom != null && yearTo != null) return `${yearFrom}–${yearTo}`;
  if (yearFrom != null) return `${yearFrom}+`;
  return `≤${yearTo}`;
}

async function assertRefsExist(input: {
  vehicleCatalogId: number;
  conditionId: number;
  statusId: number;
  colorId: number;
  year: number;
}) {
  const catalogEntry = await vehicleCatalogRepository.findById(input.vehicleCatalogId);
  if (!catalogEntry) {
    throw new ApiError(400, "მითითებული ტექნიკის კატალოგის ჩანაწერი არ არსებობს");
  }

  const outOfRange =
    (catalogEntry.yearFrom != null && input.year < catalogEntry.yearFrom) ||
    (catalogEntry.yearTo != null && input.year > catalogEntry.yearTo);
  if (outOfRange) {
    throw new ApiError(
      400,
      `წელი (${input.year}) არ ჯდება კატალოგის ჩანაწერის დასაშვებ დიაპაზონში (${formatYearRange(catalogEntry.yearFrom, catalogEntry.yearTo)})`,
    );
  }

  const condition = await lookupsRepository.findById(
    getLookupDelegate("conditions"),
    input.conditionId,
  );
  if (!condition) {
    throw new ApiError(400, "მითითებული მდგომარეობა არ არსებობს");
  }

  const status = await lookupsRepository.findById(
    getLookupDelegate("listing-statuses"),
    input.statusId,
  );
  if (!status) {
    throw new ApiError(400, "მითითებული სტატუსი არ არსებობს");
  }

  const color = await lookupsRepository.findById(getLookupDelegate("colors"), input.colorId);
  if (!color) {
    throw new ApiError(400, "მითითებული ფერი არ არსებობს");
  }
}

// Same reasoning and TTL as products.service.ts's listProducts/
// listPopularProducts — the homepage's on-sale/popular vehicle sliders hit
// these with an identical query shape on essentially every guest visit. Also
// excludes page/pageSize/sortBy for the same reason as that function's
// isCacheableOnSaleQuery: without them, a paginated storefront call sharing
// the same {onSale: true} shape would collide with this cache key and get
// served the unbounded, unpaginated cached array back as "page 1" — silently
// breaking pagination/sorting on that page for up to the cache TTL. No such
// page currently exists on the frontend (no "browse all discounted
// vehicles" grid yet), so this was latent rather than observed.
function isCacheableOnSaleQuery(query: VehicleListingListQuery): boolean {
  return (
    query.onSale === true &&
    query.categoryId == null &&
    query.categoryIds == null &&
    query.search == null &&
    query.brandIds == null &&
    query.priceMin == null &&
    query.priceMax == null &&
    query.yearMin == null &&
    query.yearMax == null &&
    query.bulkDiscountEventId == null &&
    query.featured == null &&
    query.specFilters == null &&
    query.adminFilters == null &&
    query.page == null &&
    query.pageSize == null &&
    query.sortBy == null
  );
}

// Public — backs the storefront's GEL⇄USD toggle (useUsdToGelRate.ts) and
// the admin listing form's "today's rate" hint. `rate`/`updatedAt` are both
// null only on a brand-new install with zero successful FETCH_USD_GEL_RATE
// runs yet (see settings.service.ts's getUsdToGelRate).
export async function getUsdToGelExchangeRate() {
  const [rate, updatedAt] = await Promise.all([getUsdToGelRate(), getUsdToGelRateUpdatedAt()]);
  return { rate, updatedAt };
}

// Backs VehicleShopPage.tsx's brand-checkbox facet list — the same 2 filters
// getVehicleListingsFromServer is called with today (categoryId,
// bulkDiscountEventId), but replaces that unbounded full-listing-row fetch
// (used only to re-derive this exact distinct-brand list client-side) with a
// query that returns one lean ref row per brand directly (same fix as
// products.service.ts's listProductCategoryFacets/listProductBrandFacets).
export async function listVehicleListingBrandFacets(query: {
  categoryId?: number;
  bulkDiscountEventId?: number;
}) {
  const categoryIds =
    query.categoryId != null ? await resolveCategoryAndDescendantIds(query.categoryId) : undefined;
  return vehicleListingRepository.findDistinctBrandFacets({
    categoryIds,
    bulkDiscountEventId: query.bulkDiscountEventId,
  });
}

// total/page/pageSize are real (DB-backed) whenever the caller is paginated
// — the admin list (always) or a storefront browse/search that explicitly
// sent page/pageSize. Every other caller (homepage sliders, any `limit`-only
// request) gets total = items.length, page = 1.
export async function listVehicleListings(query: VehicleListingListQuery) {
  const cacheKey = isCacheableOnSaleQuery(query)
    ? `vehicleListings:onSale:${query.limit ?? "all"}`
    : null;
  if (cacheKey) {
    const cached = cache.get<ReturnType<typeof toVehicleListingResponse>[]>(cacheKey);
    if (cached) return { items: cached, total: cached.length, page: 1, pageSize: cached.length || 1 };
  }

  // categoryId (one category + its descendants) wins over categoryIds (an
  // exact-match set — the shop page's subcategory checkboxes).
  const categoryIds =
    query.categoryId != null ? await resolveCategoryAndDescendantIds(query.categoryId) : query.categoryIds;
  const searchIds =
    query.search != null
      ? await vehicleListingRepository.findSearchRankedIds(query.search, query.limit, {
          categoryIds,
          // The admin list shows inactive listings too.
          activeOnly: query.adminFilters == null,
        })
      : undefined;
  // Resolved once regardless of whether priceMin/priceMax/price-sort is
  // actually in play this call — cheap (in-memory cached), and needed by
  // both buildWhere's price-filter OR-clause and the price-sort comparator
  // below.
  const usdToGelRate = (await getUsdToGelRate()) ?? undefined;

  // The admin panel (AdminFilterPanel, which always sends adminFilters)
  // fetches one server-paginated page (page/pageSize below) of the filtered
  // result set — see vehicleListingRepository.findManyForAdmin's comment
  // for why that path drops the 7 VehicleCatalog spec-lookup joins and caps
  // images/discounts instead of using the storefront's full include. The 7
  // dropped lookups are null-filled right after the fetch purely to satisfy
  // toVehicleListingResponse's shape — nothing reads them off an admin-list
  // row (VehicleListingsManager.tsx's table never renders engine specs; the
  // admin detail view fetches full per-listing data separately).
  const isAdminList = query.adminFilters != null;
  // Same opt-in signal as products.service.ts's listProducts — the
  // storefront shop page sends page/pageSize to get real pagination;
  // every other storefront caller keeps its old `limit`-only behavior.
  const isCustomerPaginated = !isAdminList && (query.page != null || query.pageSize != null);
  const { page, pageSize, skip, take } = resolvePage(query);

  if (isAdminList) {
    const adminCountFilters = {
      categoryIds,
      brandIds: query.brandIds,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      yearMin: query.yearMin,
      yearMax: query.yearMax,
      onSale: query.onSale,
      bulkDiscountEventId: query.bulkDiscountEventId,
      featured: query.featured,
      usdToGelRate,
      specFilters: query.specFilters,
      adminFilters: query.adminFilters,
    };
    const [adminRows, adminTotal] = await Promise.all([
      vehicleListingRepository.findManyForAdmin({ ...adminCountFilters, skip, take }),
      vehicleListingRepository.countForAdmin(adminCountFilters),
    ]);
    const rows = adminRows.map(nullFillVehicleCatalogSpecs);
    const result = rows.map(toVehicleListingResponse);
    return { items: result, total: adminTotal, page, pageSize };
  }

  if (isCustomerPaginated) {
    const filters = {
      categoryIds,
      searchIds,
      brandIds: query.brandIds,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      yearMin: query.yearMin,
      yearMax: query.yearMax,
      onSale: query.onSale,
      bulkDiscountEventId: query.bulkDiscountEventId,
      featured: query.featured,
      usdToGelRate,
      specFilters: query.specFilters,
    };

    // Price sort orders by the effective (discount-aware, GEL-normalized)
    // price the card shows — not a column, so: ids of the whole filtered set
    // (cheap), Postgres orders them and returns just this page, and only
    // that page's card rows are loaded (same approach as
    // products.service.ts's listProducts). `total` stays exact.
    if (query.sortBy === "price-asc" || query.sortBy === "price-desc") {
      const matchingIds = await vehicleListingRepository.findIds(filters);
      const pageIds = await vehicleListingRepository.findIdsOrderedByEffectivePrice(
        matchingIds,
        query.sortBy === "price-asc" ? "asc" : "desc",
        usdToGelRate ?? 1,
        skip,
        take,
      );
      const rows = await vehicleListingRepository.findByIds(pageIds);
      const rowById = new Map(rows.map((row) => [row.id, row]));
      const pageRows = pageIds
        .map((id) => rowById.get(id))
        .filter((row): row is NonNullable<typeof row> => row != null);
      const result = pageRows.map(nullFillVehicleCatalogSpecs).map(toVehicleListingResponse);
      return { items: result, total: matchingIds.length, page, pageSize };
    }

    // Default ("newest") / year-desc sort: both plain DB-orderable columns —
    // a normal skip/take + a matching count(), both honoring searchIds (an
    // id-in filter, not a relevance re-sort). `paginate: true` overrides
    // findMany's legacy "suppress skip/take whenever searchIds is set"
    // behavior.
    const [rows, total] = await Promise.all([
      vehicleListingRepository.findMany({
        ...filters,
        skip,
        limit: take,
        sortBy: query.sortBy,
        paginate: true,
      }),
      vehicleListingRepository.count(filters),
    ]);
    const result = rows.map(nullFillVehicleCatalogSpecs).map(toVehicleListingResponse);
    return { items: result, total, page, pageSize };
  }

  // Legacy, non-paginated customer path (homepage sliders, any caller that
  // only ever sent `limit`) — unchanged behavior.
  // Capped like products.service.ts's legacy path (UNPAGINATED_LIST_MAX).
  const legacyLimit = query.limit ?? UNPAGINATED_LIST_MAX;
  const legacyFilters = {
    categoryIds,
    searchIds,
    brandIds: query.brandIds,
    priceMin: query.priceMin,
    priceMax: query.priceMax,
    yearMin: query.yearMin,
    yearMax: query.yearMax,
    onSale: query.onSale,
    bulkDiscountEventId: query.bulkDiscountEventId,
    featured: query.featured,
    usdToGelRate,
    specFilters: query.specFilters,
  };

  let result: ReturnType<typeof toVehicleListingResponse>[];
  if (searchIds == null) {
    const rows = await vehicleListingRepository.findMany({ ...legacyFilters, limit: legacyLimit });
    result = rows.map(nullFillVehicleCatalogSpecs).map(toVehicleListingResponse);
  } else {
    // Same as products.service.ts's listProducts: narrow the ranked
    // candidate pool by the other filters as ids only, keep the best
    // `limit` in relevance order, and load card rows just for those (the
    // header suggestions show 4) — `id: {in}` doesn't preserve order.
    const rankById = new Map(searchIds.map((id, index) => [id, index]));
    const matchingIds = await vehicleListingRepository.findIds(legacyFilters);
    const topIds = matchingIds
      .sort((a, b) => (rankById.get(a) ?? 0) - (rankById.get(b) ?? 0))
      .slice(0, legacyLimit);
    const rows = await vehicleListingRepository.findByIds(topIds);
    const rowById = new Map(rows.map((row) => [row.id, row]));
    result = topIds
      .map((id) => rowById.get(id))
      .filter((row): row is NonNullable<typeof row> => row != null)
      .map(nullFillVehicleCatalogSpecs)
      .map(toVehicleListingResponse);
  }

  if (cacheKey) cache.set(cacheKey, result, (await getHomepageCacheTtlMinutes()) * 60_000);
  return { items: result, total: result.length, page: 1, pageSize: result.length || 1 };
}

// The sitemap's listing URLs — the parts buildVehicleListingSlug and the
// category path need, plus lastModified, for every active listing.
export function listVehicleListingSitemapEntries() {
  return vehicleListingRepository.findSitemapEntries();
}

// Homepage "popular vehicles" slider — see
// vehicleListingRepository.findPopularListingIds for the ranking logic;
// this just re-fetches full rows for the ranked ids and preserves their
// order (findByIds/`in` queries don't). Cached the same way and for the
// same reason as listVehicleListings' on-sale path above.
export async function listPopularVehicleListings(limit: number) {
  const cacheKey = `vehicleListings:popular:${limit}`;
  const cached = cache.get<ReturnType<typeof toVehicleListingResponse>[]>(cacheKey);
  if (cached) return cached;

  const rankedIds = await vehicleListingRepository.findPopularListingIds(limit);
  if (rankedIds.length === 0) return [];

  const rows = await vehicleListingRepository.findByIds(rankedIds);
  const rowById = new Map(rows.map((row) => [row.id, row]));
  const result = rankedIds
    .map((id) => rowById.get(id))
    .filter((row): row is NonNullable<typeof row> => row != null)
    .map((row) => toVehicleListingResponse(nullFillVehicleCatalogSpecs(row)));

  cache.set(cacheKey, result, (await getHomepageCacheTtlMinutes()) * 60_000);
  return result;
}

// The only caller of this is the guest listing-detail page (see
// vehicle-listings.ts's getVehicleListingFromServer) — admin editing reads
// from the already-loaded table row instead of re-fetching by id, so it's
// safe to always count this as a real view.
export async function getVehicleListing(id: number) {
  const row = await vehicleListingRepository.findById(id);
  // Deactivated listings 404 the same as a genuinely nonexistent id — an
  // admin pulling a listing from sale must make it unreachable here too,
  // not just absent from browsing/search (findMany above).
  if (!row || !row.isActive) {
    throw new ApiError(404, "განცხადება ვერ მოიძებნა", "VEHICLE_LISTING_NOT_FOUND");
  }
  // Not awaited: the page shouldn't wait on (or fail because of) a counter.
  vehicleListingRepository.incrementViewCount(id).catch(() => {});
  return toVehicleListingResponse(row);
}

// Admin "full view" counterpart to getVehicleListing — adds sales history,
// same reasoning as products.service.ts's getProductDetailAdmin.
export async function getVehicleListingDetailAdmin(id: number) {
  const row = await vehicleListingRepository.findById(id);
  if (!row) {
    throw new ApiError(404, "განცხადება ვერ მოიძებნა", "VEHICLE_LISTING_NOT_FOUND");
  }

  const sales = await vehicleListingRepository.findSalesSummary(id);
  return { ...toVehicleListingResponse(row), sales };
}

export async function createVehicleListing(input: CreateVehicleListingInput) {
  await assertRefsExist(input);

  const row = await vehicleListingRepository.create(input);
  invalidateCategoryItemCounts();
  return toVehicleListingResponse(row);
}

export async function updateVehicleListing(id: number, input: UpdateVehicleListingInput) {
  const existing = await vehicleListingRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "განცხადება ვერ მოიძებნა");
  }

  // Mirrors vehicle-listing-discounts.service.ts's own discountPrice-below-
  // price guard, in the opposite direction — that one only checks a
  // discount against the listing's price at the moment the discount is
  // created/edited; without this, lowering the listing's own price
  // afterward could leave a discount priced *above* the new price, and
  // findActiveDiscount/checkout would charge that stale, now-higher
  // "discount" price without ever questioning it. Checked against every
  // discount that hasn't ended yet (not just the currently-active one) — a
  // SCHEDULED discount is just as vulnerable to this once its window opens.
  if (input.price !== undefined) {
    const conflictingDiscount = findDiscountAtOrAbovePrice(existing.discounts, Number(input.price));
    if (conflictingDiscount) {
      throw new ApiError(
        400,
        "ახალი ფასი ვერ იქნება ფასდაკლების ფასზე დაბალი ან ტოლი — ჯერ შეცვალეთ ან გააუქმეთ ფასდაკლება",
      );
    }
  }

  // A discount's discountPrice has no currency of its own — it's read in
  // the listing's CURRENT priceCurrency. Switching the currency would
  // silently re-denominate every discount (a 9,000 USD sale price becoming
  // 9,000 GEL ≈ a third of the bike's value), and the price guard above
  // can't catch it (it compares bare numbers). So the switch is refused
  // while any discount is active or still scheduled.
  if (input.priceCurrency !== undefined && input.priceCurrency !== existing.priceCurrency) {
    const now = new Date();
    if (existing.discounts.some((discount) => discount.endDate >= now)) {
      throw new ApiError(
        400,
        "ვალუტის შეცვლა შეუძლებელია, სანამ განცხადებას აქვს მოქმედი ან დაგეგმილი ფასდაკლება — ჯერ წაშალეთ ან დაასრულეთ ფასდაკლება",
        "VEHICLE_LISTING_CURRENCY_HAS_DISCOUNTS",
      );
    }
  }

  await assertRefsExist({
    vehicleCatalogId: input.vehicleCatalogId ?? existing.vehicleCatalog.id,
    conditionId: input.conditionId ?? existing.condition.id,
    statusId: input.statusId ?? existing.status.id,
    colorId: input.colorId ?? existing.color.id,
    year: input.year ?? existing.year,
  });

  // Same "apply as a delta against the DB's live value, not an absolute
  // overwrite" reasoning as product-variants.service.ts's identical
  // treatment — see that module's updateProductVariant for the full
  // "resurrection" scenario this closes.
  const { stockQuantity, previousStockQuantity, ...rest } = input;
  let stockDelta: number | undefined;
  let stockConflict = false;
  if (stockQuantity !== undefined) {
    const baseline = previousStockQuantity ?? existing.stockQuantity;
    stockDelta = stockQuantity - baseline;
    stockConflict = baseline !== existing.stockQuantity;
  }

  const row = await vehicleListingRepository.update(id, rest, stockDelta);
  invalidateCategoryItemCounts();
  return { ...toVehicleListingResponse(row), stockConflict };
}

export async function deleteVehicleListing(id: number) {
  const existing = await vehicleListingRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "განცხადება ვერ მოიძებნა");
  }

  try {
    await vehicleListingRepository.delete(id);
    invalidateCategoryItemCounts();
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ApiError(400, "ეს ჩანაწერი გამოიყენება სხვა ჩანაწერებში, ვერ წაიშლება");
    }
    throw error;
  }

  // existing.images (vehicleListingInclude) was read before the delete
  // above cascaded the VehicleListingImage rows away — this listing has no
  // single "own image" field, only the gallery.
  for (const image of existing.images) {
    void deleteUploadedImage(image.imageUrl);
  }
}
