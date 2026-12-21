import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/ApiError.js";
import { cache } from "../../lib/cache.js";
import { productsRepository } from "../products/products.repository.js";
import {
  toCardResponse as toProductResponse,
  buildVehicleCompatibilityWhere,
  includeVehicleIndependent,
} from "../products/products.service.js";
import { productFitmentRepository } from "../product-fitment/product-fitment.repository.js";
import { productViewsRepository } from "../product-views/product-views.repository.js";
import {
  getRecommendationsCacheTtlMinutes,
  getRecommendationsDefaultLimit,
  getRecommendationOrderWeight,
  getRecommendationViewWeight,
  getRecommendationWishlistWeight,
} from "../settings/settings.service.js";
import { recommendationsRepository } from "./recommendations.repository.js";
import { tagsRepository } from "../tags/tags.repository.js";
import { getCategoryTree, type CategoryTreeNode } from "../categories/category-tree-cache.js";
import type { Prisma } from "../../generated/prisma/index.js";

// Same TTL and reasoning as products.service.ts's HOMEPAGE_CACHE_TTL_MS —
// none of these rankings are personalized in a way that changing
// second-to-second matters, and this is a low-traffic regional storefront
// where a longer window actually gets reused instead of mostly expiring
// between visits. listRecommendedForUser's cache is keyed by userId (see
// below), so caching it is still safe even though its content is
// personalized — no cross-user leakage, just less recomputation for the
// same visitor's repeat page loads. Admin-configurable via Settings
// (getRecommendationsCacheTtlMinutes, in minutes — converted to ms at each
// cache.set call site below).

// Re-orders a findByIds/findManyRaw result (which doesn't preserve `in`
// array order) back into a ranked id list's order — same pattern
// products.service.ts's listPopularProducts already uses.
function reorderByIds<T extends { id: number }>(rows: T[], ids: number[]): T[] {
  const rowById = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => rowById.get(id)).filter((row): row is T => row != null);
}

async function assertProductExists(productId: number) {
  const product = await productsRepository.findById(productId);
  if (!product) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა", "PRODUCT_NOT_FOUND");
  }
  return product;
}

// "Similar products" — same category as the anchor, optionally narrowed to
// ones compatible with the shopper's selected vehicle, ranked by how many
// vehicles they explicitly share fitment with (a soft similarity signal —
// see product-fitment.repository.ts's findOverlapCounts for why it's
// explicit-fitment-only rather than the full rule-aware compatibility set).
export async function listSimilarProducts(
  productId: number,
  options: { vehicleCatalogId?: number; limit?: number },
) {
  const anchor = await assertProductExists(productId);
  const limit = options.limit ?? (await getRecommendationsDefaultLimit());
  const poolSize = Math.min(100, limit * 5);

  // Narrowing, not "parts that fit" — vehicle-independent products (e.g.
  // helmets) stay in (see includeVehicleIndependent).
  const vehicleCompatibilityWhere = options.vehicleCatalogId
    ? await includeVehicleIndependent(await buildVehicleCompatibilityWhere(options.vehicleCatalogId))
    : undefined;

  const candidates = await productsRepository.findMany({
    categoryIds: [anchor.categoryId],
    excludeProductId: productId,
    vehicleCompatibilityWhere,
    limit: poolSize,
  });
  if (candidates.length === 0) return [];

  const anchorFitments = await productFitmentRepository.findMany(productId);
  const anchorVehicleIds = anchorFitments.map((fitment) => fitment.vehicleCatalog.id);
  const overlapCounts =
    anchorVehicleIds.length > 0
      ? await productFitmentRepository.findOverlapCounts(
          candidates.map((candidate) => candidate.id),
          anchorVehicleIds,
        )
      : new Map<number, number>();

  const ranked = [...candidates].sort(
    (a, b) => (overlapCounts.get(b.id) ?? 0) - (overlapCounts.get(a.id) ?? 0),
  );

  return Promise.all(ranked.slice(0, limit).map(toProductResponse));
}

// Algorithmic "frequently bought together" — co-purchase counts from
// products.repository.ts's findCoOccurringProductIds, optionally narrowed to
// vehicle-compatible companions. Independent of the admin-curated
// ProductBuyTogether table (see BuyTogether.tsx on the frontend); this is
// meant as a fallback shown when the admin hasn't curated anything for a
// given product.
async function computeFrequentlyBoughtTogether(
  productId: number,
  options: { vehicleCatalogId?: number; limit: number },
) {
  const poolSize = Math.min(100, options.limit * 5);

  const coOccurringIds = await productsRepository.findCoOccurringProductIds(productId, poolSize);
  if (coOccurringIds.length === 0) return [];

  let rankedIds = coOccurringIds;
  if (options.vehicleCatalogId != null) {
    const where = await includeVehicleIndependent(await buildVehicleCompatibilityWhere(options.vehicleCatalogId));
    const matching = await productsRepository.findIdsMatchingWhere(coOccurringIds, where);
    const allowedIds = new Set(matching.map((row) => row.id));
    rankedIds = coOccurringIds.filter((id) => allowedIds.has(id));
  }

  const finalIds = rankedIds.slice(0, options.limit);
  if (finalIds.length === 0) return [];

  const rows = await productsRepository.findByIds(finalIds);
  return Promise.all(reorderByIds(rows, finalIds).map(toProductResponse));
}

// A vehicleCatalogId that doesn't exist matches nothing anyway — answered
// with an empty list WITHOUT computing or caching, so walking arbitrary ids
// can't fill the cache (see lib/cache.ts). Undefined (no vehicle) is fine.
async function isKnownVehicle(vehicleCatalogId: number | undefined): Promise<boolean> {
  if (vehicleCatalogId == null) return true;
  return (await prisma.vehicleCatalog.count({ where: { id: vehicleCatalogId } })) > 0;
}

// Not personalized — same result for every visitor looking at this product
// (optionally narrowed to the same selected vehicle), so it's cached
// globally by (productId, vehicleCatalogId, limit) rather than per-visitor.
export async function listFrequentlyBoughtTogether(
  productId: number,
  options: { vehicleCatalogId?: number; limit?: number },
) {
  await assertProductExists(productId);
  if (!(await isKnownVehicle(options.vehicleCatalogId))) return [];
  const limit = options.limit ?? (await getRecommendationsDefaultLimit());
  const cacheKey = `recommendations:boughtTogether:${productId}:${options.vehicleCatalogId ?? "all"}:${limit}`;

  const cached = cache.get<Awaited<ReturnType<typeof toProductResponse>>[]>(cacheKey);
  if (cached) return cached;

  const result = await computeFrequentlyBoughtTogether(productId, {
    vehicleCatalogId: options.vehicleCatalogId,
    limit,
  });
  cache.set(cacheKey, result, (await getRecommendationsCacheTtlMinutes()) * 60_000);
  return result;
}

// "Customers who viewed this also viewed" — view-based co-occurrence
// (product-views.repository.ts's findCoViewedProductIds), same shape as
// listFrequentlyBoughtTogether but from browsing behavior instead of
// completed purchases. A much higher-volume signal (views vastly outnumber
// orders), so it's useful even early on when order history is thin.
async function computeViewedTogether(productId: number, options: { vehicleCatalogId?: number; limit: number }) {
  const poolSize = Math.min(100, options.limit * 5);

  const coViewedIds = await productViewsRepository.findCoViewedProductIds(productId, poolSize);
  if (coViewedIds.length === 0) return [];

  let rankedIds = coViewedIds;
  if (options.vehicleCatalogId != null) {
    const where = await includeVehicleIndependent(await buildVehicleCompatibilityWhere(options.vehicleCatalogId));
    const matching = await productsRepository.findIdsMatchingWhere(coViewedIds, where);
    const allowedIds = new Set(matching.map((row) => row.id));
    rankedIds = coViewedIds.filter((id) => allowedIds.has(id));
  }

  const finalIds = rankedIds.slice(0, options.limit);
  if (finalIds.length === 0) return [];

  const rows = await productsRepository.findByIds(finalIds);
  return Promise.all(reorderByIds(rows, finalIds).map(toProductResponse));
}

// Not personalized, cached the same way and for the same reason as
// listFrequentlyBoughtTogether above.
export async function listViewedTogether(
  productId: number,
  options: { vehicleCatalogId?: number; limit?: number },
) {
  await assertProductExists(productId);
  const limit = options.limit ?? (await getRecommendationsDefaultLimit());
  if (!(await isKnownVehicle(options.vehicleCatalogId))) return [];
  const cacheKey = `recommendations:viewedTogether:${productId}:${options.vehicleCatalogId ?? "all"}:${limit}`;

  const cached = cache.get<Awaited<ReturnType<typeof toProductResponse>>[]>(cacheKey);
  if (cached) return cached;

  const result = await computeViewedTogether(productId, {
    vehicleCatalogId: options.vehicleCatalogId,
    limit,
  });
  cache.set(cacheKey, result, (await getRecommendationsCacheTtlMinutes()) * 60_000);
  return result;
}

// "Popular for your vehicle" — same order-quantity ranking as the homepage
// POPULAR_PRODUCTS section, restricted to products compatible with one
// vehicle (the shopper's SELECTED_VEHICLE_COOKIE pick).
async function computePopularForVehicle(vehicleCatalogId: number, limit: number) {
  const vehicleWhere = await buildVehicleCompatibilityWhere(vehicleCatalogId);
  const rankedIds = await productsRepository.findPopularProductIds(limit, { productWhere: vehicleWhere });
  if (rankedIds.length === 0) return [];

  const rows = await productsRepository.findByIds(rankedIds);
  return Promise.all(reorderByIds(rows, rankedIds).map(toProductResponse));
}

// Not personalized (same result for every visitor with this vehicle
// selected), cached globally by (vehicleCatalogId, limit) — same reasoning
// as listFrequentlyBoughtTogether above.
export async function listPopularForVehicle(vehicleCatalogId: number, limit?: number) {
  if (!(await isKnownVehicle(vehicleCatalogId))) return [];
  const resolvedLimit = limit ?? (await getRecommendationsDefaultLimit());
  const cacheKey = `recommendations:popularForVehicle:${vehicleCatalogId}:${resolvedLimit}`;

  const cached = cache.get<Awaited<ReturnType<typeof toProductResponse>>[]>(cacheKey);
  if (cached) return cached;

  const result = await computePopularForVehicle(vehicleCatalogId, resolvedLimit);
  cache.set(cacheKey, result, (await getRecommendationsCacheTtlMinutes()) * 60_000);
  return result;
}

type SourceProduct = { id: number; categoryId: number; productBrandId: number | null };

// "Recommended for you" — rules (also listed for the admin next to the
// homepage section, HomepageSectionsManager's RECOMMENDED_FOR_YOU notes):
//
// Signals: the visitor's purchases (not cancelled orders), wishlist and
// viewed products. No signal at all -> empty list, and the storefront hides
// the section (popular products already have their own section).
//
// Never shown: a bought product; a viewed product (the "recently viewed"
// section has those); a product the category repurchase rule blocks
// (Category.repurchaseAfterDays — a bought helmet blocks the other helmets,
// a bought oil blocks oils until its N days pass); a product with no active
// variant; a part that fits none of the garage vehicles (vehicle-independent
// gear always passes); seasonal gear of the opposite season to what was
// bought/saved (unless it's a buy-together companion).
//
// Shown, in this order:
//   1. wishlist products not bought yet — at most half the section (more
//      only when nothing else fills it);
//   2. the admin's curated buy-together pairs of bought/saved/viewed products;
//   3. products sharing a buy-together tag with them (another category);
//   4. consumables due again (the category's N days since the last purchase
//      have passed);
//   5. same-season gear (incl. all-season) as what was bought/saved, from
//      other categories;
//   6. alternatives in categories they viewed/saved but haven't bought from.
// Within a step: by signal strength (purchase > wishlist > view, admin
// weights), then products of brands they bought/saved/viewed, then newest.
const WISHLIST_SHARE = 0.5;
const CURATED_COMPANION_MULTIPLIER = 2;
const TAG_COMPANION_MULTIPLIER = 1.5;
// Companions are looked up for the strongest source products only.
const COMPANION_SOURCE_LIMIT = 12;
const TAG_COMPANIONS_PER_SOURCE = 12;
// Lean candidate rows scored in memory (ids + category/brand/season only).
const CANDIDATE_POOL_LIMIT = 2000;
const DAY_MS = 86_400_000;
const SEASON_KEYS = ["SUMMER", "WINTER"];
const ALL_SEASON_KEY = "ALL_SEASON";

const TIER_CURATED = 1;
const TIER_TAG = 2;
const TIER_REPURCHASE_DUE = 3;
const TIER_SEASON = 4;
const TIER_ALTERNATIVE = 5;

export async function listRecommendedForUser(userId: number, limit?: number) {
  const resolvedLimit = limit ?? (await getRecommendationsDefaultLimit());
  const cacheKey = `recommendations:forUser:${userId}:${resolvedLimit}`;
  const cached = cache.get<Awaited<ReturnType<typeof toProductResponse>>[]>(cacheKey);
  if (cached) return cached;

  const [purchaseRows, wishlistRows, viewRows, garageRows] = await Promise.all([
    recommendationsRepository.findPurchases(userId),
    recommendationsRepository.findWishlistProducts({ userId }),
    productViewsRepository.findViewAffinity(userId),
    recommendationsRepository.findGarageVehicleCatalogIds(userId),
  ]);
  const result = await computeRecommended({
    purchases: purchaseRows.flatMap((row) =>
      row.productVariant ? [{ product: row.productVariant.product, orderedAt: row.order.createdAt }] : [],
    ),
    wishlist: wishlistRows.flatMap((row) => (row.product ? [row.product] : [])),
    views: viewRows.map((row) => row.product),
    garageVehicleIds: garageRows.map((row) => row.vehicleCatalogId),
    limit: resolvedLimit,
  });
  cache.set(cacheKey, result, (await getRecommendationsCacheTtlMinutes()) * 60_000);
  return result;
}

// "Recommended for you" for a signed-out visitor: their product views and
// wishlist (the shared guest-id cookie, when there is one) and their cookie
// garage's vehicles (sent by the storefront — the guest garage isn't in the
// database). Same rules as for a customer, minus purchases.
export async function listRecommendedForGuest(
  guestId: string | undefined,
  vehicleCatalogIds: number[],
  limit?: number,
) {
  const resolvedLimit = limit ?? (await getRecommendationsDefaultLimit());
  const vehicles = [...new Set(vehicleCatalogIds)].sort((a, b) => a - b);
  const cacheKey = `recommendations:forGuest:${guestId ?? "-"}:${vehicles.join(",")}:${resolvedLimit}`;
  const cached = cache.get<Awaited<ReturnType<typeof toProductResponse>>[]>(cacheKey);
  if (cached) return cached;

  const [viewRows, wishlistRows] = guestId
    ? await Promise.all([
        productViewsRepository.findGuestViewAffinity(guestId),
        recommendationsRepository.findWishlistProducts({ guestId }),
      ])
    : [[], []];
  const result = await computeRecommended({
    purchases: [],
    wishlist: wishlistRows.flatMap((row) => (row.product ? [row.product] : [])),
    views: viewRows.map((row) => row.product),
    garageVehicleIds: vehicles,
    limit: resolvedLimit,
  });
  cache.set(cacheKey, result, (await getRecommendationsCacheTtlMinutes()) * 60_000);
  return result;
}

// A category's repurchase rule (Category.repurchaseAfterDays): the nearest
// ancestor-or-self with a value set — that category is the group — else
// "never again", for just this category.
function makeRepurchaseRuleResolver(tree: CategoryTreeNode[]) {
  const byId = new Map(tree.map((node) => [node.id, node]));
  const resolved = new Map<number, { groupId: number; days: number }>();
  return (categoryId: number) => {
    const hit = resolved.get(categoryId);
    if (hit) return hit;
    let rule = { groupId: categoryId, days: 0 };
    const seen = new Set<number>();
    let current = byId.get(categoryId);
    while (current && !seen.has(current.id)) {
      if (current.repurchaseAfterDays != null) {
        rule = { groupId: current.id, days: current.repurchaseAfterDays };
        break;
      }
      seen.add(current.id);
      current = current.parentId != null ? byId.get(current.parentId) : undefined;
    }
    resolved.set(categoryId, rule);
    return rule;
  };
}

function addTo(map: Map<number, number>, key: number, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}

async function computeRecommended({
  purchases,
  wishlist,
  views,
  garageVehicleIds: rawGarageVehicleIds,
  limit,
}: {
  purchases: { product: SourceProduct; orderedAt: Date }[];
  wishlist: SourceProduct[];
  views: SourceProduct[];
  garageVehicleIds: number[];
  limit: number;
}) {
  if (purchases.length === 0 && wishlist.length === 0 && views.length === 0) return [];

  const [orderWeight, wishlistWeight, viewWeight, tree] = await Promise.all([
    getRecommendationOrderWeight(),
    getRecommendationWishlistWeight(),
    getRecommendationViewWeight(),
    getCategoryTree(),
  ]);
  const ruleOf = makeRepurchaseRuleResolver(tree);

  // Repurchase rules: each group's latest purchase -> blocked (never again,
  // or its N days haven't passed) or due (they have).
  const boughtIds = new Set(purchases.map((row) => row.product.id));
  const lastBoughtByGroup = new Map<number, number>();
  for (const { product, orderedAt } of purchases) {
    const { groupId } = ruleOf(product.categoryId);
    lastBoughtByGroup.set(groupId, Math.max(lastBoughtByGroup.get(groupId) ?? 0, orderedAt.getTime()));
  }
  const blockedGroups = new Set<number>();
  const dueGroups = new Set<number>();
  const now = Date.now();
  for (const [groupId, lastBoughtAt] of lastBoughtByGroup) {
    const { days } = ruleOf(groupId);
    if (days === 0 || now < lastBoughtAt + days * DAY_MS) blockedGroups.add(groupId);
    else dueGroups.add(groupId);
  }
  const isBlocked = (categoryId: number) => blockedGroups.has(ruleOf(categoryId).groupId);

  // Wishlist products not bought (and not blocked), newest saved first.
  const wishlistIds = [
    ...new Set(wishlist.filter((p) => !boughtIds.has(p.id) && !isBlocked(p.categoryId)).map((p) => p.id)),
  ];

  // Signal strength per source product and per brand.
  const sourceWeights = new Map<number, number>();
  const brandScores = new Map<number, number>();
  const addSource = (product: SourceProduct, weight: number) => {
    addTo(sourceWeights, product.id, weight);
    if (product.productBrandId != null) addTo(brandScores, product.productBrandId, weight);
  };
  for (const { product } of purchases) addSource(product, orderWeight);
  for (const product of wishlist) addSource(product, wishlistWeight);
  for (const product of views) addSource(product, viewWeight);

  // Step 6: groups they're still choosing in (viewed/saved, not bought).
  const alternativeGroupScores = new Map<number, number>();
  for (const [products, weight] of [
    [views, viewWeight],
    [wishlist, wishlistWeight],
  ] as const) {
    for (const product of products) {
      const { groupId } = ruleOf(product.categoryId);
      if (!lastBoughtByGroup.has(groupId)) addTo(alternativeGroupScores, groupId, weight);
    }
  }

  // Step 5: seasons of what they bought/saved.
  const seasonRows = await recommendationsRepository.findSeasonKeys(
    [...boughtIds, ...wishlist.map((product) => product.id)],
    SEASON_KEYS,
  );
  const sourceSeasons = new Set(seasonRows.flatMap((row) => (row.option ? [row.option.key] : [])));

  const { curated, tagged } = await scoreCompanions(sourceWeights);

  // Garage vehicles narrow to what fits them — plus every vehicle-independent
  // category (helmets, riding gear, …), which fits any vehicle.
  const garageVehicleIds = [...new Set(rawGarageVehicleIds)];
  const vehicleWhere: Prisma.ProductWhereInput | undefined =
    garageVehicleIds.length > 0
      ? await includeVehicleIndependent({
          OR: await Promise.all(garageVehicleIds.map((id) => buildVehicleCompatibilityWhere(id))),
        })
      : undefined;

  const groupCategoryIds = (groups: Set<number> | Map<number, number>) =>
    tree.filter((node) => groups.has(ruleOf(node.id).groupId)).map((node) => node.id);
  const companionIds = [...new Set([...curated.keys(), ...tagged.keys()])];
  const categoryIds = [...new Set([...groupCategoryIds(dueGroups), ...groupCategoryIds(alternativeGroupScores)])];
  const seasonMatchKeys = sourceSeasons.size > 0 ? [...sourceSeasons, ALL_SEASON_KEY] : [];
  const matchWhere: Prisma.ProductWhereInput = {
    OR: [
      ...(companionIds.length > 0 ? [{ id: { in: companionIds } }] : []),
      ...(categoryIds.length > 0 ? [{ categoryId: { in: categoryIds } }] : []),
      ...(seasonMatchKeys.length > 0
        ? [{ attributeValues: { some: { option: { key: { in: seasonMatchKeys } } } } }]
        : []),
    ],
  };

  const excludeIds = [...new Set([...boughtIds, ...wishlistIds, ...views.map((product) => product.id)])];
  const [wishlistRows, candidates] = await Promise.all([
    wishlistIds.length > 0
      ? recommendationsRepository.findCandidateRows({ id: { in: wishlistIds } }, [], wishlistIds.length, [])
      : [],
    matchWhere.OR!.length > 0
      ? recommendationsRepository.findCandidateRows(
          vehicleWhere ? { AND: [matchWhere, vehicleWhere] } : matchWhere,
          excludeIds,
          CANDIDATE_POOL_LIMIT,
          [...SEASON_KEYS, ALL_SEASON_KEY],
        )
      : [],
  ]);

  // Steps 2–6: each product's best step, then signal strength, brand, newest.
  const ranked: { id: number; tier: number; score: number; brand: number; index: number }[] = [];
  candidates.forEach((candidate, index) => {
    const { groupId } = ruleOf(candidate.categoryId);
    if (blockedGroups.has(groupId)) return;
    const seasonKey = candidate.attributeValues[0]?.option?.key;
    const curatedScore = curated.get(candidate.id);
    const tagScore = tagged.get(candidate.id);
    const isCompanion = curatedScore != null || tagScore != null;
    const oppositeSeason =
      sourceSeasons.size > 0 && seasonKey != null && SEASON_KEYS.includes(seasonKey) && !sourceSeasons.has(seasonKey);
    if (oppositeSeason && !isCompanion) return;

    let tier: number;
    let score = 0;
    if (curatedScore != null) {
      tier = TIER_CURATED;
      score = curatedScore;
    } else if (tagScore != null) {
      tier = TIER_TAG;
      score = tagScore;
    } else if (dueGroups.has(groupId)) {
      tier = TIER_REPURCHASE_DUE;
    } else if (seasonKey != null && seasonMatchKeys.includes(seasonKey)) {
      tier = TIER_SEASON;
    } else if (alternativeGroupScores.has(groupId)) {
      tier = TIER_ALTERNATIVE;
      score = alternativeGroupScores.get(groupId)!;
    } else {
      return;
    }
    const brand = candidate.productBrandId != null ? (brandScores.get(candidate.productBrandId) ?? 0) : 0;
    ranked.push({ id: candidate.id, tier, score, brand, index });
  });
  ranked.sort((a, b) => a.tier - b.tier || b.score - a.score || b.brand - a.brand || a.index - b.index);

  // Step 1: wishlist first, at most half — unless nothing else fills it.
  const activeWishlistIds = reorderByIds(wishlistRows, wishlistIds).map((row) => row.id);
  const otherIds = ranked.map((entry) => entry.id);
  const wishlistCap = Math.ceil(limit * WISHLIST_SHARE);
  const otherCount = Math.min(otherIds.length, limit - Math.min(activeWishlistIds.length, wishlistCap));
  const wishlistCount = Math.min(activeWishlistIds.length, limit - otherCount);
  const finalIds = [...activeWishlistIds.slice(0, wishlistCount), ...otherIds.slice(0, otherCount)];
  if (finalIds.length === 0) return [];

  const rows = await productsRepository.findByIds(finalIds);
  return Promise.all(reorderByIds(rows, finalIds).map(toProductResponse));
}

// Buy-together companions of the strongest source products: their curated
// pairs, and products sharing one of their buy-together tags (in another
// category — tagsRepository.findCompanionCandidateIds), each worth the
// source's weight times the multiplier above.
async function scoreCompanions(sourceWeights: Map<number, number>) {
  const curated = new Map<number, number>();
  const tagged = new Map<number, number>();
  if (sourceWeights.size === 0) return { curated, tagged };
  const sources = [...sourceWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, COMPANION_SOURCE_LIMIT);
  const sourceIds = sources.map(([id]) => id);

  const [pairs, sourceCategories] = await Promise.all([
    recommendationsRepository.findBuyTogetherPairs(sourceIds),
    prisma.product.findMany({ where: { id: { in: sourceIds } }, select: { id: true, categoryId: true } }),
  ]);
  for (const pair of pairs) {
    addTo(curated, pair.relatedProductId, (sourceWeights.get(pair.productId) ?? 0) * CURATED_COMPANION_MULTIPLIER);
  }

  const categoryById = new Map(sourceCategories.map((row) => [row.id, row.categoryId]));
  const tagCompanions = await Promise.all(
    sources.map(async ([id, weight]) => {
      const categoryId = categoryById.get(id);
      if (categoryId == null) return [];
      const rows = await tagsRepository.findCompanionCandidateIds(id, categoryId, TAG_COMPANIONS_PER_SOURCE);
      return rows.map((row) => ({ id: row.id, weight }));
    }),
  );
  for (const companion of tagCompanions.flat()) addTo(tagged, companion.id, companion.weight * TAG_COMPANION_MULTIPLIER);
  return { curated, tagged };
}
