import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/prisma/index.js";
import { getSpecFieldDefinition } from "../vehicle-category-filters/vehicle-spec-fields.registry.js";
import { applyVehicleListingAdminFilters } from "../filters/vehicle-listing/vehicle-listing-admin-filter-registry.js";
import type { FilterEntry } from "../filters/filter-request.schema.js";
import { getSalesSummaryLimit, getSearchResultCap } from "../settings/settings.service.js";
import type { SpecFilterInput } from "./vehicle-listing.schema.js";
import { recomputePercentDiscounts } from "../../lib/discounts.js";

const namedRefSelect = { id: true, nameKa: true, nameEn: true, nameRu: true, slug: true } as const;
const brandModelRefSelect = { id: true, name: true, slug: true } as const;
const CANCELLED_KEY = "CANCELLED";

function candidatePoolSize(limit: number): number {
  return Math.min(1000, Math.max(limit * 20, 200));
}

export const vehicleListingInclude = {
  vehicleCatalog: {
    include: {
      brand: { select: brandModelRefSelect },
      model: { select: { ...brandModelRefSelect, category: { select: namedRefSelect } } },
      fuelType: true,
      transmissionType: true,
      coolingType: true,
      finalDriveType: true,
      driveType: true,
      startType: true,
      powertrainType: true,
    },
  },
  condition: true,
  status: true,
  color: true,
  discounts: { orderBy: { startDate: "desc" } },
  images: { orderBy: { position: "asc" } },
} as const;

const include = vehicleListingInclude;

// Lean admin-list projection — see products.repository.ts's
// adminListInclude for the identical reasoning (the admin list has no
// limit/pagination on the backend — fetch-everything-filtered,
// paginate-client-side — unlike storefront browsing, which is always
// limit-bounded). VehicleListingsManager.tsx's table only ever renders
// brand/model name, year, condition/color/status name, price +
// activeDiscount, one thumbnail, and stock/isActive — never the 7
// VehicleCatalog spec-lookup joins (fuelType/transmissionType/coolingType/
// finalDriveType/driveType/startType/powertrainType, each a separate join
// vehicle-listing.service.ts's toVehicleListingResponse null-fills below
// for this path), the full images gallery, or a listing's whole discount
// history.
//
// Exported — cart.repository.ts and wishlist.repository.ts reuse this exact
// shape too. Neither VehicleListingCard.tsx (wishlist) nor cart.service.ts's
// own price computation reads any of the 7 dropped spec-lookup relations
// either, so there's no reason those two paths carried the full storefront-
// detail include (7 extra joins, the whole discount history, every image)
// when this already-proven-safe, already-null-filled-elsewhere shape covers
// everything both of them actually use.
export const adminListInclude = {
  vehicleCatalog: {
    include: {
      brand: { select: brandModelRefSelect },
      model: { select: { ...brandModelRefSelect, category: { select: namedRefSelect } } },
    },
  },
  condition: true,
  status: true,
  color: true,
  // All of them, not the latest 5: findActiveDiscount picks the active one
  // from this list, and with 5+ later-starting (scheduled) discounts the
  // active one fell off the end — cards and checkout then charged full price
  // while the detail page showed the sale. A listing has a handful at most.
  discounts: { orderBy: { startDate: "desc" } },
  images: { orderBy: { position: "asc" }, take: 1 },
} as const;

type VehicleListingWriteData = {
  vehicleCatalogId: number;
  conditionId: number;
  statusId: number;
  colorId: number;
  year: number;
  mileageKm?: number | null;
  warrantyValue?: number | null;
  warrantyUnit?: "YEAR" | "MONTH" | null;
  isActive?: boolean;
  priceCurrency?: "GEL" | "USD";
  price: number;
  stockQuantity?: number;
  descriptionKa?: string | null;
  descriptionEn?: string | null;
  descriptionRu?: string | null;
  isFeaturedOnHomepage?: boolean;
  isCustomsCleared?: boolean;
};

function buildWhere(filters: {
  categoryIds?: number[];
  // Pre-ranked by findSearchRankedIds below (pg_trgm word-similarity) — see
  // products.repository.ts's identical pattern for the full rationale.
  searchIds?: number[];
  brandIds?: number[];
  priceMin?: number;
  priceMax?: number;
  yearMin?: number;
  yearMax?: number;
  onSale?: boolean;
  // Narrows onSale-style filtering to listings discounted specifically as
  // part of one BulkDiscountEvent — same purpose as products.repository.ts's
  // identical field (see that file's comment).
  bulkDiscountEventId?: number;
  featured?: boolean;
  // Resolved once by vehicle-listing.service.ts (getUsdToGelRate) — lets
  // priceMin/priceMax (always GEL from the shopper's perspective) match
  // USD-priced listings too, by converting the bounds instead of the price
  // column itself. Falls back to 1 (no conversion) if the rate isn't
  // available yet — see vehicle-listing.prisma's priceCurrency comment.
  usdToGelRate?: number;
  specFilters?: SpecFilterInput;
  adminFilters?: FilterEntry[];
}): Prisma.VehicleListingWhereInput | undefined {
  const and: Prisma.VehicleListingWhereInput[] = [];

  if (filters.categoryIds && filters.categoryIds.length > 0) {
    and.push({ vehicleCatalog: { model: { categoryId: { in: filters.categoryIds } } } });
  }

  if (filters.searchIds) {
    and.push({ id: { in: filters.searchIds } });
  }

  if (filters.brandIds && filters.brandIds.length > 0) {
    and.push({ vehicleCatalog: { brandId: { in: filters.brandIds } } });
  }

  if (filters.priceMin != null || filters.priceMax != null) {
    const rate = filters.usdToGelRate ?? 1;
    and.push({
      OR: [
        {
          priceCurrency: "GEL",
          price: {
            ...(filters.priceMin != null ? { gte: filters.priceMin } : {}),
            ...(filters.priceMax != null ? { lte: filters.priceMax } : {}),
          },
        },
        {
          priceCurrency: "USD",
          price: {
            ...(filters.priceMin != null ? { gte: filters.priceMin / rate } : {}),
            ...(filters.priceMax != null ? { lte: filters.priceMax / rate } : {}),
          },
        },
      ],
    });
  }

  if (filters.yearMin != null || filters.yearMax != null) {
    and.push({
      year: {
        ...(filters.yearMin != null ? { gte: filters.yearMin } : {}),
        ...(filters.yearMax != null ? { lte: filters.yearMax } : {}),
      },
    });
  }

  if (filters.onSale) {
    const now = new Date();
    and.push({ discounts: { some: { startDate: { lte: now }, endDate: { gte: now } } } });
  }

  if (filters.bulkDiscountEventId != null) {
    const now = new Date();
    and.push({
      discounts: {
        some: {
          bulkDiscountEventId: filters.bulkDiscountEventId,
          startDate: { lte: now },
          endDate: { gte: now },
        },
      },
    });
  }

  if (filters.featured) {
    and.push({ isFeaturedOnHomepage: true });
  }

  // Spec fields resolve to a dynamic column name at runtime (see
  // vehicle-spec-fields.registry.ts) — Prisma's generated WhereInput type
  // can't express "one of these known keys, chosen at runtime", so the
  // constructed clause is cast back to it. Almost all resolve to a
  // VehicleCatalog column (the default when `table` is omitted); IS_CUSTOMS_
  // CLEARED is the one VehicleListing-level exception (see the registry's
  // own comment) and is pushed at the top level instead of nested under
  // `vehicleCatalog`.
  for (const lookupFilter of filters.specFilters?.lookupFilters ?? []) {
    const { column } = getSpecFieldDefinition(lookupFilter.field);
    and.push({
      vehicleCatalog: { [column]: { in: lookupFilter.ids } } as Prisma.VehicleCatalogWhereInput,
    });
  }

  for (const range of filters.specFilters?.numberRanges ?? []) {
    const { column } = getSpecFieldDefinition(range.field);
    and.push({
      vehicleCatalog: {
        [column]: {
          ...(range.min != null ? { gte: range.min } : {}),
          ...(range.max != null ? { lte: range.max } : {}),
        },
      } as Prisma.VehicleCatalogWhereInput,
    });
  }

  for (const field of filters.specFilters?.booleanFields ?? []) {
    const { table = "VehicleCatalog", column } = getSpecFieldDefinition(field);
    and.push(
      table === "VehicleListing"
        ? ({ [column]: true } as Prisma.VehicleListingWhereInput)
        : ({ vehicleCatalog: { [column]: true } } as Prisma.VehicleListingWhereInput),
    );
  }

  const adminWhere = applyVehicleListingAdminFilters(filters.adminFilters);
  if (adminWhere) and.push(adminWhere);

  return and.length > 0 ? { AND: and } : undefined;
}

// Customer browse/search filter shape shared by count/findIds below.
export type CustomerListingFilters = {
  categoryIds?: number[];
  searchIds?: number[];
  brandIds?: number[];
  priceMin?: number;
  priceMax?: number;
  yearMin?: number;
  yearMax?: number;
  onSale?: boolean;
  bulkDiscountEventId?: number;
  featured?: boolean;
  usdToGelRate?: number;
  specFilters?: SpecFilterInput;
};

export type VehicleListingSortBy = "newest" | "year-desc" | "price-asc" | "price-desc";

// Only the plain-column sorts — price-asc/price-desc order by each listing's
// *effective* (discount-aware, GEL-normalized) price, which isn't a column,
// so those go through findIdsOrderedByEffectivePrice's raw query instead
// (see vehicle-listing.service.ts's listVehicleListings).
function resolveOrderBy(sortBy: VehicleListingSortBy | undefined): Prisma.VehicleListingOrderByWithRelationInput[] {
  if (sortBy === "year-desc") return [{ year: "desc" }];
  // Most-garaged vehicles first (VehicleCatalog.popularity, kept live by the
  // garage module), createdAt as the tiebreaker for equally popular
  // (including brand-new, popularity 0) entries.
  return [{ vehicleCatalog: { popularity: "desc" } }, { createdAt: "desc" }];
}

export const vehicleListingRepository = {
  findMany(filters: {
    categoryIds?: number[];
    searchIds?: number[];
    brandIds?: number[];
    priceMin?: number;
    priceMax?: number;
    yearMin?: number;
    yearMax?: number;
    onSale?: boolean;
    bulkDiscountEventId?: number;
    featured?: boolean;
    usdToGelRate?: number;
    specFilters?: SpecFilterInput;
    adminFilters?: FilterEntry[];
    limit?: number;
    // Real offset pagination (see vehicle-listing.service.ts's
    // listVehicleListings) — only ever set together with `limit` acting as
    // the page size.
    skip?: number;
    sortBy?: VehicleListingSortBy;
    // True for a real paginated storefront request (page/pageSize sent) —
    // applies skip/take even when searchIds is set. False/absent (every
    // legacy caller, and the effective-price-sorted storefront path — see
    // listVehicleListings) preserves the old behavior: skip/take are
    // suppressed whenever searchIds is present, so the caller can fetch
    // every matching candidate itself and slice to `limit` itself.
    paginate?: boolean;
  }) {
    const structuredWhere = buildWhere(filters);
    const suppressPagination = !filters.paginate && filters.searchIds != null;
    // adminListInclude, not the full 7-join `include` — this is the
    // card-rendering storefront browse/search path (shop/category grid,
    // search), same reasoning as adminListInclude's own comment above (and
    // the identical fix already applied to cart/wishlist): a card never
    // reads the 7 VehicleCatalog spec-lookup joins, the full discount
    // history, or the full image gallery. vehicle-listing.service.ts
    // null-fills the 7 dropped lookups after the fetch, same as its
    // existing admin-list branch.
    return prisma.vehicleListing.findMany({
      // Customer-facing path only (findManyForAdmin below is the admin
      // equivalent) — a listing an admin has pulled from sale must not
      // appear in storefront browsing/search.
      where: { AND: [...(structuredWhere ? [structuredWhere] : []), { isActive: true }] },
      include: adminListInclude,
      orderBy: resolveOrderBy(filters.sortBy),
      skip: suppressPagination ? undefined : filters.skip,
      take: suppressPagination ? undefined : filters.limit,
    });
  },

  findSitemapEntries() {
    return prisma.vehicleListing.findMany({
      where: { isActive: true },
      select: {
        id: true,
        year: true,
        updatedAt: true,
        vehicleCatalog: {
          select: {
            brand: { select: { slug: true } },
            model: { select: { slug: true, category: { select: { slug: true } } } },
          },
        },
      },
      orderBy: { id: "asc" },
    });
  },

  // Paired with findMany above — same where-shape (including the isActive
  // exclusion and searchIds, when present), for real "how many pages"
  // totals on the customer browse/search path.
  count(filters: CustomerListingFilters) {
    const structuredWhere = buildWhere(filters);
    return prisma.vehicleListing.count({
      where: { AND: [...(structuredWhere ? [structuredWhere] : []), { isActive: true }] },
    });
  },

  // Just the ids of every customer-visible listing matching `filters` (same
  // where-shape as count above) — the input to
  // findIdsOrderedByEffectivePrice, cheap even for a large filtered set,
  // unlike full card rows.
  async findIds(filters: CustomerListingFilters): Promise<number[]> {
    const structuredWhere = buildWhere(filters);
    const rows = await prisma.vehicleListing.findMany({
      where: { AND: [...(structuredWhere ? [structuredWhere] : []), { isActive: true }] },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  },

  // One page of `ids`, ordered in Postgres by the price the listing card
  // shows: its currently-active discount price if any (the latest-starting
  // discount whose [startDate, endDate] contains now — same rule as
  // lib/discounts.ts's findActiveDiscount over the startDate-desc rows the
  // card loads), else its regular price — normalized to GEL (a USD listing
  // and its discount share the listing's currency) so GEL and USD listings
  // sort together. Ties keep the shop's default order (most-garaged model
  // first, then newest), then id so pages never overlap. Replaces a
  // fetch-every-match + JS sort + slice.
  async findIdsOrderedByEffectivePrice(
    ids: number[],
    direction: "asc" | "desc",
    usdToGelRate: number,
    skip: number,
    take: number,
  ): Promise<number[]> {
    if (ids.length === 0) return [];
    const order = direction === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    // DateTime columns are UTC wall time in `timestamp` (no zone) — casting
    // the ISO string to ::timestamp compares in that same frame.
    const now = new Date().toISOString();
    const rows = await prisma.$queryRaw<{ id: number }[]>`
      SELECT vl."id"
      FROM "dbo"."VehicleListing" vl
      JOIN "dbo"."VehicleCatalog" vc ON vc."id" = vl."vehicleCatalogId"
      WHERE vl."id" = ANY(${ids}::int[])
      ORDER BY
        COALESCE(
          (
            SELECT d."discountPrice"
            FROM "dbo"."VehicleListingDiscount" d
            WHERE d."vehicleListingId" = vl."id"
              AND d."startDate" <= ${now}::timestamp
              AND ${now}::timestamp <= d."endDate"
            ORDER BY d."startDate" DESC
            LIMIT 1
          ),
          vl."price"
        ) * CASE WHEN vl."priceCurrency" = 'USD' THEN ${usdToGelRate}::numeric ELSE 1 END ${order},
        vc."popularity" DESC,
        vl."createdAt" DESC,
        vl."id" DESC
      OFFSET ${skip}
      LIMIT ${take}
    `;
    return rows.map((row) => row.id);
  },

  // See adminListInclude above for why this is a separate method rather
  // than findMany with a different include — no `searchIds`, since the
  // admin panel never sends one (it always fetches the filtered set
  // unranked, same ordering as findMany's default); skip/take below give it
  // real server-side pagination instead of findMany's relevance-driven
  // `limit`.
  findManyForAdmin(filters: {
    categoryIds?: number[];
    brandIds?: number[];
    priceMin?: number;
    priceMax?: number;
    yearMin?: number;
    yearMax?: number;
    onSale?: boolean;
    bulkDiscountEventId?: number;
    featured?: boolean;
    usdToGelRate?: number;
    specFilters?: SpecFilterInput;
    adminFilters?: FilterEntry[];
    skip?: number;
    take?: number;
  }) {
    return prisma.vehicleListing.findMany({
      where: buildWhere(filters),
      include: adminListInclude,
      orderBy: [{ vehicleCatalog: { popularity: "desc" } }, { createdAt: "desc" }],
      skip: filters.skip,
      take: filters.take,
    });
  },

  // Paired with findManyForAdmin above — same buildWhere call, so the count
  // always matches what that query would return unpaginated.
  countForAdmin(filters: {
    categoryIds?: number[];
    brandIds?: number[];
    priceMin?: number;
    priceMax?: number;
    yearMin?: number;
    yearMax?: number;
    onSale?: boolean;
    bulkDiscountEventId?: number;
    featured?: boolean;
    usdToGelRate?: number;
    specFilters?: SpecFilterInput;
    adminFilters?: FilterEntry[];
  }) {
    return prisma.vehicleListing.count({ where: buildWhere(filters) });
  },

  // Backs VehicleShopPage.tsx's brand-checkbox facet list — the distinct
  // brands among listings matching these filters, same where-shape as
  // findMany (including the isActive exclusion), but one lean ref row per
  // brand instead of every matching listing's full card data (same fix as
  // findDistinctCategoryFacets in products.repository.ts).
  findDistinctBrandFacets(filters: { categoryIds?: number[]; bulkDiscountEventId?: number }) {
    const structuredWhere = buildWhere(filters);
    // Brands with a matching listing (EXISTS in SQL) — not one row per
    // catalog entry deduplicated in memory (Prisma's `distinct`).
    return prisma.brand.findMany({
      where: {
        vehicles: {
          some: {
            listings: { some: { AND: [...(structuredWhere ? [structuredWhere] : []), { isActive: true }] } },
          },
        },
      },
      select: brandModelRefSelect,
      orderBy: { name: "asc" },
    });
  },

  // The shop-visible listings under `categoryIds` with their year, customs
  // status and catalog specs — what the vehicle filter sidebar's automatic
  // filters, option counts and ranges are computed from (see
  // vehicle-category-filters.service.ts). A showroom's stock is small, so
  // reading the rows beats one aggregate query per spec column.
  // `filters`: every shop filter EXCEPT brand and spec ones (those are the
  // facets — see vehicle-category-filters.service.ts's
  // getVehicleFacetCounts, which applies them itself per facet).
  findSpecFacetRows(categoryIds: number[], filters: Omit<CustomerListingFilters, "categoryIds" | "brandIds" | "specFilters"> = {}) {
    const structuredWhere = buildWhere({ ...filters, categoryIds });
    return prisma.vehicleListing.findMany({
      where: { AND: [...(structuredWhere ? [structuredWhere] : []), { isActive: true }] },
      select: { year: true, isCustomsCleared: true, vehicleCatalog: true },
    });
  },

  // Typo-tolerant, relevance-ranked search across brand/model name — see
  // products.repository.ts's findSearchRankedIds for the full pg_trgm
  // word_similarity rationale (identical reasoning, applied here to the
  // Brand/Model tables the listing joins through instead of Product's own
  // name columns).
  // Same reasoning as products.repository.ts's findSearchRankedIds — bounds
  // this method so an overly generic search term can't pull back an
  // unbounded number of ranked candidates. Admin-configurable via Settings
  // (getSearchResultCap), default 500.
  // `scope`: see products.repository.ts's findSearchRankedIds — filters
  // applied before the cap, not after.
  async findSearchRankedIds(
    search: string,
    limit?: number,
    scope: { categoryIds?: number[]; activeOnly?: boolean } = {},
  ): Promise<number[]> {
    const cap = limit != null ? candidatePoolSize(limit) : await getSearchResultCap();
    const categoryFilter =
      scope.categoryIds && scope.categoryIds.length > 0
        ? Prisma.sql`AND m."categoryId" IN (${Prisma.join(scope.categoryIds)})`
        : Prisma.empty;
    const activeFilter = scope.activeOnly ? Prisma.sql`AND vl."isActive"` : Prisma.empty;
    const rows = await prisma.$queryRaw<{ id: number }[]>`
      SELECT vl.id
      FROM "dbo"."VehicleListing" vl
      JOIN "dbo"."VehicleCatalog" vc ON vc.id = vl."vehicleCatalogId"
      JOIN "cla"."Brand" b ON b.id = vc."brandId"
      JOIN "cla"."Model" m ON m.id = vc."modelId"
      WHERE (b.name %> ${search} OR m.name %> ${search})
        ${categoryFilter}
        ${activeFilter}
      ORDER BY
        GREATEST(word_similarity(${search}, b.name), word_similarity(${search}, m.name)) DESC,
        -- Tiebreaker for ties at the max score — see products.repository.ts's
        -- identical findSearchRankedIds comment for why this is needed.
        LENGTH(b.name) + LENGTH(m.name) ASC
      LIMIT ${cap}
    `;
    return rows.map((row) => row.id);
  },

  // Customer-facing only (vehicle-listing.service.ts's
  // listPopularVehicleListings) — excludes a listing an admin has since
  // deactivated, same reasoning as findMany above. adminListInclude, not the
  // full include, for the same card-rendering reasoning as findMany above.
  findByIds(ids: number[]) {
    return prisma.vehicleListing.findMany({
      where: { id: { in: ids }, isActive: true },
      include: adminListInclude,
    });
  },

  // Ranks listings by total sold quantity (OrderItem.quantity, grouped by
  // vehicleListingId directly — unlike products there's no variant
  // indirection, so unlike products.repository.ts's findPopularProductIds
  // this needs no JS-side rollup: the DB can sort and limit directly) —
  // powers the homepage "popular vehicles" slider. Returns just the ordered
  // id list; callers fetch full rows via findByIds and must re-apply this
  // order themselves (findByIds/`in` queries don't).
  async findPopularListingIds(limit: number): Promise<number[]> {
    const grouped = await prisma.orderItem.groupBy({
      by: ["vehicleListingId"],
      where: { vehicleListingId: { not: null }, order: { status: { key: { not: CANCELLED_KEY } } } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: limit,
    });
    return grouped.map((group) => group.vehicleListingId as number);
  },

  findById(id: number) {
    return prisma.vehicleListing.findUnique({ where: { id }, include });
  },

  // Lean projection for promo-codes.service.ts's cart-item matching —
  // batched across every listing in the cart instead of a per-item findById
  // pulling the full detail `include` (fuelType/transmissionType/
  // coolingType/finalDriveType/driveType/startType/powertrainType lookup
  // objects, images, discounts, ...), none of which that matching logic
  // reads. Every scalar VehicleSpecField.column (vehicle-spec-fields.
  // registry.ts) is selected directly — cheap (plain ints/booleans on the
  // one row already being fetched), and it's simpler and just as fast as
  // resolving only the one column a given promo code's own specField
  // happens to need.
  findManyForPromoMatch(ids: number[]) {
    return prisma.vehicleListing.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        vehicleCatalog: {
          select: {
            brandId: true,
            modelId: true,
            model: { select: { categoryId: true } },
            fuelTypeId: true,
            transmissionTypeId: true,
            coolingTypeId: true,
            finalDriveTypeId: true,
            driveTypeId: true,
            startTypeId: true,
            powertrainTypeId: true,
            engineVolumeCc: true,
            enginePowerHp: true,
            cylinderCount: true,
            gearCount: true,
            seatCount: true,
            weightKg: true,
            seatHeightMm: true,
            fuelTankLiters: true,
            oilCapacityLiters: true,
            topSpeedKmh: true,
            motorPowerWatt: true,
            batteryCapacityWh: true,
            rangeKm: true,
            chargingTimeMinutes: true,
            hasAbs: true,
            hasLockingDifferential: true,
            isCustomsCleared: true,
          },
        },
      },
    });
  },

  // Global counter bump — see getVehicleListing in vehicle-listing.service.ts.
  // Independent of the per-visitor VehicleListingView tracking (see
  // vehicle-listing-views module), same split as Product.viewCount.
  // Raw SQL so the view doesn't stamp @updatedAt — see
  // products.repository.ts's incrementViewCount.
  incrementViewCount(id: number) {
    return prisma.$executeRaw`UPDATE "dbo"."VehicleListing" SET "viewCount" = "viewCount" + 1 WHERE "id" = ${id}`;
  },

  // Sales history for the admin detail modal — same shape as
  // products.repository.ts's findSalesSummary, but simpler: OrderItem
  // already has a direct vehicleListingId (no variant indirection needed).
  async findSalesSummary(listingId: number) {
    const where = { vehicleListingId: listingId };
    const salesSummaryLimit = await getSalesSummaryLimit();
    const [totals, distinctOrders, recentItems] = await Promise.all([
      prisma.orderItem.aggregate({ where, _sum: { quantity: true, lineTotal: true } }),
      prisma.orderItem.findMany({ where, select: { orderId: true }, distinct: ["orderId"] }),
      prisma.orderItem.findMany({
        where,
        select: {
          quantity: true,
          lineTotal: true,
          order: {
            select: {
              id: true,
              orderCode: true,
              createdAt: true,
              status: { select: { nameKa: true } },
              user: { select: { firstName: true, lastName: true, email: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: salesSummaryLimit,
      }),
    ]);

    return {
      totalQuantitySold: totals._sum.quantity ?? 0,
      totalRevenue: Number(totals._sum.lineTotal ?? 0),
      orderCount: distinctOrders.length,
      recentOrders: recentItems.map((item) => ({
        orderId: item.order.id,
        orderCode: item.order.orderCode,
        createdAt: item.order.createdAt,
        buyerName: `${item.order.user.firstName} ${item.order.user.lastName}`.trim(),
        buyerEmail: item.order.user.email,
        quantity: item.quantity,
        lineTotal: Number(item.lineTotal),
        status: item.order.status.nameKa,
      })),
    };
  },

  create(data: VehicleListingWriteData) {
    return prisma.vehicleListing.create({ data, include });
  },

  // Same "apply as an atomic clamped delta instead of an absolute
  // overwrite" reasoning as product-variants.repository.ts's identical
  // `update` — see vehicle-listing.service.ts's updateVehicleListing.
  update(id: number, data: Partial<VehicleListingWriteData>, stockDelta?: number) {
    const priceChanged = data.price !== undefined;
    if (!stockDelta && !priceChanged) {
      return prisma.vehicleListing.update({ where: { id }, data, include });
    }
    return prisma.$transaction(async (tx) => {
      if (stockDelta) {
        await tx.$executeRaw`
          UPDATE "dbo"."VehicleListing"
          SET "stockQuantity" = GREATEST("stockQuantity" + ${stockDelta}, 0)
          WHERE "id" = ${id}
        `;
      }
      if (!priceChanged) return tx.vehicleListing.update({ where: { id }, data, include });
      // A new list price re-derives its percent discounts (see
      // lib/discounts.ts) before the row — with those discounts — is read back.
      await tx.vehicleListing.update({ where: { id }, data });
      await recomputePercentDiscounts(tx, "VEHICLE_LISTING", id);
      return tx.vehicleListing.findUniqueOrThrow({ where: { id }, include });
    });
  },

  delete(id: number) {
    return prisma.vehicleListing.delete({ where: { id } });
  },
};
