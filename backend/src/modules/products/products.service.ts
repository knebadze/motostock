import type { z } from "zod";
import { invalidateCategoryItemCounts, resolveSizeScale,
  getOnlinePurchaseBlockedCategoryIds,
  getVehicleFitmentDisabledCategoryIds,
} from "../categories/categories.service.js";
import { tagsRepository } from "../tags/tags.repository.js";
import { pickTagCompanionIds } from "./tag-companions.js";
import { ApiError } from "../../lib/ApiError.js";
import type { Expect, ResponseMatches } from "../../lib/response-contract.js";
import { prisma } from "../../config/prisma.js";
import { runUniqueCheckedWrite } from "../../lib/prismaErrors.js";
import { currentSeasonKey } from "../../lib/season.js";
import { cache } from "../../lib/cache.js";
import { findActiveDiscount } from "../../lib/discounts.js";
import { computeLowStockQuantity } from "../../lib/low-stock.js";
import { isForeignKeyViolation } from "../../lib/prismaErrors.js";
import { resolvePage } from "../../lib/pagination.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { categoriesRepository } from "../categories/categories.repository.js";
import { productBrandsRepository } from "../product-brands/product-brands.repository.js";
import { attributesRepository } from "../attributes/attributes.repository.js";
import { productVariantImagesRepository } from "../product-variant-images/product-variant-images.repository.js";
import { attributeOptionsRepository } from "../attribute-options/attribute-options.repository.js";
import { resolveAttributeCategoryIds, resolveCategoryAndAncestorIds } from "../attributes/attributes.service.js";
import { resolveCategoryAndDescendantIds } from "../categories/categories.service.js";
import { buildCollectionProductWhere } from "../collections/collections.service.js";
import { vehicleCatalogRepository } from "../vehicle-catalog/vehicle-catalog.repository.js";
import { getLookupDelegate } from "../lookups/lookups.registry.js";
import { lookupsRepository } from "../lookups/lookups.repository.js";
import { getSpecFieldDefinition } from "../vehicle-category-filters/vehicle-spec-fields.registry.js";
import { getHomepageCacheTtlMinutes } from "../settings/settings.service.js";
import {
  toDiscountResponse,
  type DiscountRow,
} from "../product-variant-discounts/product-variant-discounts.service.js";
import { toImageResponse } from "../product-variant-images/product-variant-images.service.js";
import { productsRepository } from "./products.repository.js";
import { recordSlugRenameInTransaction } from "../slug-redirects/slug-redirects.service.js";
import type {
  CreateProductInput,
  ProductAttributeValueInput,
  ProductListQuery,
  UpdateProductInput,
} from "./products.schema.js";
import type {
  productCardResponseSchema,
  productDetailAdminResponseSchema,
  productDetailResponseSchema,
  productResponseSchema,
} from "./products.schema.js";
import type { AttributeValueType, Prisma, VehicleSpecField } from "../../generated/prisma/index.js";
import type { VehicleSpecFieldInput } from "../product-fitment-rules/product-fitment-rules.schema.js";

type NamedRefRow = {
  id: number;
  nameKa: string;
  nameEn: string;
  nameRu: string;
  slug: string;
  lowStockBadgeEnabled: boolean;
};

type UnitRefRow = {
  id: number;
  nameKa: string;
  nameEn: string;
  nameRu: string;
  abbreviationKa: string;
  abbreviationEn: string;
  abbreviationRu: string;
};

type AttributeValueRow = {
  attributeId: number;
  attribute: {
    id: number;
    nameKa: string;
    nameEn: string;
    nameRu: string;
    valueType: AttributeValueType;
    unit: UnitRefRow | null;
  };
  valueText: string | null;
  valueNumber: { toString(): string } | null;
  valueBoolean: boolean | null;
  option: { id: number; key: string; labelKa: string; labelEn: string; labelRu: string } | null;
};

type DiscountSummaryRow = { discountPrice: { toString(): string }; startDate: Date; endDate: Date };
type VariantSummaryRow = {
  price: { toString(): string };
  stockQuantity: number;
  discounts: DiscountSummaryRow[];
};

function findActiveDiscountPrice(discounts: DiscountSummaryRow[]): number | null {
  const active = findActiveDiscount(discounts);
  return active ? Number(active.discountPrice) : null;
}

// The card shows one price pair, so among every variant currently on
// discount, surface the one with the lowest discounted price (its own
// regular price alongside it, so the crossed-out price always matches the
// discount it belongs to).
function findCardActiveDiscount(
  variants: VariantSummaryRow[],
): { price: number; discountPrice: number } | null {
  let cheapest: { price: number; discountPrice: number } | null = null;
  for (const variant of variants) {
    const discountPrice = findActiveDiscountPrice(variant.discounts);
    if (discountPrice == null) continue;
    if (cheapest == null || discountPrice < cheapest.discountPrice) {
      cheapest = { price: Number(variant.price), discountPrice };
    }
  }
  return cheapest;
}

// What every card query selects (productsRepository's productCardSelect).
type ProductCardRow = {
  id: number;
  category: NamedRefRow;
  productBrand: BrandModelRefRow | null;
  nameKa: string;
  nameEn: string;
  nameRu: string;
  imageUrl: string | null;
  slug: string;
  viewCount: number;
  isFeaturedOnHomepage: boolean;
  variants: VariantSummaryRow[];
  createdAt: Date;
  updatedAt: Date;
};

type ProductRow = ProductCardRow & {
  descriptionKa: string | null;
  descriptionEn: string | null;
  descriptionRu: string | null;
  metaTitleKa: string | null;
  metaTitleEn: string | null;
  metaTitleRu: string | null;
  metaDescriptionKa: string | null;
  metaDescriptionEn: string | null;
  metaDescriptionRu: string | null;
  attributeValues: AttributeValueRow[];
};

function toNamedRef(row: NamedRefRow) {
  return { id: row.id, name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu }, slug: row.slug };
}

// The lean "product card" response (products.schema.ts's
// productCardResponseSchema) — every grid/slider/list surface, here and in
// wishlist/product-views/product-buy-together/recommendations.
export async function toCardResponse(row: ProductCardRow) {
  const totalStock = row.variants.reduce((sum, v) => sum + v.stockQuantity, 0);
  return {
    id: row.id,
    category: toNamedRef(row.category),
    productBrand: row.productBrand,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    slug: row.slug,
    imageUrl: row.imageUrl,
    variantCount: row.variants.length,
    minPrice: row.variants.length > 0 ? Math.min(...row.variants.map((v) => Number(v.price))) : null,
    totalStock,
    lowStockQuantity: await computeLowStockQuantity(totalStock, row.category.lowStockBadgeEnabled),
    activeDiscount: findCardActiveDiscount(row.variants),
    viewCount: row.viewCount,
    isFeaturedOnHomepage: row.isFeaturedOnHomepage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// The full Product (card + descriptions, SEO meta, attribute values) — the
// product page, admin detail/edit and compare.
export async function toResponse(row: ProductRow) {
  return {
    ...(await toCardResponse(row)),
    metaTitleKa: row.metaTitleKa,
    metaTitleEn: row.metaTitleEn,
    metaTitleRu: row.metaTitleRu,
    metaDescriptionKa: row.metaDescriptionKa,
    metaDescriptionEn: row.metaDescriptionEn,
    metaDescriptionRu: row.metaDescriptionRu,
    descriptionKa: row.descriptionKa,
    descriptionEn: row.descriptionEn,
    descriptionRu: row.descriptionRu,
    attributeValues: row.attributeValues.map((value) => ({
      attributeId: value.attributeId,
      attributeName: {
        ka: value.attribute.nameKa,
        en: value.attribute.nameEn,
        ru: value.attribute.nameRu,
      },
      valueType: value.attribute.valueType,
      unit: value.attribute.unit
        ? {
            id: value.attribute.unit.id,
            name: {
              ka: value.attribute.unit.nameKa,
              en: value.attribute.unit.nameEn,
              ru: value.attribute.unit.nameRu,
            },
            abbreviation: {
              ka: value.attribute.unit.abbreviationKa,
              en: value.attribute.unit.abbreviationEn,
              ru: value.attribute.unit.abbreviationRu,
            },
          }
        : null,
      valueText: value.valueText,
      valueNumber: value.valueNumber != null ? Number(value.valueNumber) : null,
      valueBoolean: value.valueBoolean,
      option: value.option
        ? {
            id: value.option.id,
            key: value.option.key,
            label: { ka: value.option.labelKa, en: value.option.labelEn, ru: value.option.labelRu },
          }
        : null,
    })),
  };
}

type LookupRow = { id: number; key: string; nameKa: string; nameEn: string; nameRu: string };
type ImageRow = { id: number; imageUrl: string; position: number };

type VariantDetailRow = {
  id: number;
  sku: string | null;
  price: { toString(): string };
  stockQuantity: number;
  isActive: boolean;
  size: LookupRow | null;
  color: LookupRow | null;
  condition: LookupRow | null;
  status: LookupRow | null;
  images: ImageRow[];
  discounts: DiscountRow[];
};

type BrandModelRefRow = { id: number; name: string; slug: string };

type FitmentRow = {
  vehicleCatalog: {
    id: number;
    brand: BrandModelRefRow;
    model: BrandModelRefRow;
  };
};

type FitmentRuleRow = {
  id: number;
  type: "CATEGORY" | "SPEC" | "ALL";
  category: NamedRefRow | null;
  specField: VehicleSpecField | null;
  specLookupItemId: number | null;
};

type ProductDetailRow = Omit<ProductRow, "variants"> & {
  variants: VariantDetailRow[];
  fitments: FitmentRow[];
  fitmentRules: FitmentRuleRow[];
  buyTogether: { relatedProduct: ProductCardRow }[];
};

async function toVariantDetailResponse(row: VariantDetailRow, lowStockBadgeEnabled: boolean) {
  const activeDiscount = findActiveDiscount(row.discounts);

  return {
    id: row.id,
    sku: row.sku,
    price: Number(row.price),
    stockQuantity: row.stockQuantity,
    // Per-variant, not the product-level totalStock aggregate — the detail
    // page's badge should reflect whichever variant the shopper currently
    // has selected.
    lowStockQuantity: await computeLowStockQuantity(row.stockQuantity, lowStockBadgeEnabled),
    isActive: row.isActive,
    size: row.size,
    color: row.color,
    condition: row.condition,
    status: row.status,
    images: row.images.map(toImageResponse),
    discounts: row.discounts.map(toDiscountResponse),
    activeDiscount: activeDiscount ? { discountPrice: Number(activeDiscount.discountPrice) } : null,
  };
}

// Fitment rules aren't enumerated as individual vehicles on the detail page
// (an "all vehicles" rule would mean listing hundreds of catalog rows) —
// instead each rule is summarized as one badge ("Motorcycles", "Final drive:
// chain", "All vehicles"), alongside the explicit fitments list.
async function toFitmentRuleResponse(rule: FitmentRuleRow) {
  let specFieldLabel = null;
  let specValue = null;

  if (rule.specField && rule.specLookupItemId != null) {
    const definition = getSpecFieldDefinition(rule.specField);
    specFieldLabel = { ka: definition.nameKa, en: definition.nameEn, ru: definition.nameRu };
    if (definition.lookupType) {
      specValue = await lookupsRepository.findById(
        getLookupDelegate(definition.lookupType),
        rule.specLookupItemId,
      );
    }
  }

  return {
    id: rule.id,
    type: rule.type,
    category: rule.category ? toNamedRef(rule.category) : null,
    // The column is the full VehicleSpecField enum (shared with the numeric
    // vehicle filters), but a fitment rule can only ever be written with one
    // of the lookup-backed fields — product-fitment-rules.schema.ts's
    // vehicleSpecFieldSchema rejects the rest — which is exactly what the
    // documented response type promises.
    specField: rule.specField as VehicleSpecFieldInput | null,
    specFieldLabel,
    specValue,
  };
}

// Exported for reuse by getProductDetailAdmin below.
export async function toDetailResponse(row: ProductDetailRow) {
  const sizeScale = await resolveSizeScale(row.category.id);
  return {
    ...(await toResponse(row)),
    // Label for the variant picker's size axis ("ზომა", "მოცულობა", ...).
    sizeLabel: sizeScale ? { ka: sizeScale.nameKa, en: sizeScale.nameEn, ru: sizeScale.nameRu } : null,
    variants: await Promise.all(
      row.variants.map((variant) =>
        toVariantDetailResponse(variant, row.category.lowStockBadgeEnabled),
      ),
    ),
    fitments: row.fitments.map((fitment) => ({
      id: fitment.vehicleCatalog.id,
      brand: fitment.vehicleCatalog.brand,
      model: fitment.vehicleCatalog.model,
    })),
    fitmentRules: await Promise.all(row.fitmentRules.map(toFitmentRuleResponse)),
    buyTogether: await Promise.all(row.buyTogether.map((link) => toCardResponse(link.relatedProduct))),
  };
}

async function assertCategoryExists(categoryId: number) {
  const category = await categoriesRepository.findById(categoryId);
  if (!category) {
    throw new ApiError(400, "მითითებული კატეგორია არ არსებობს");
  }
}

// The brand must exist AND sell into the product's category — linked to
// it or to one of its ancestors, the same rule the admin brand picker and
// the Excel import use (product-brands.service.ts's listProductBrands with
// categoryId). Without this, an API call (or a stale form) could attach
// any brand to any product.
async function assertProductBrandFitsCategory(productBrandId: number, categoryId: number) {
  const [productBrand, scopeCategoryIds] = await Promise.all([
    productBrandsRepository.findById(productBrandId),
    resolveCategoryAndAncestorIds(categoryId),
  ]);
  if (!productBrand) {
    throw new ApiError(400, "მითითებული ბრენდი არ არსებობს");
  }
  const scope = new Set(scopeCategoryIds);
  if (!productBrand.categories.some((link) => scope.has(link.category.id))) {
    throw new ApiError(
      400,
      `ბრენდი „${productBrand.name}“ ამ კატეგორიას არ ეკუთვნის — აირჩიეთ სხვა ბრენდი ან ბრენდს დაუმატეთ ეს კატეგორია`,
      "PRODUCT_BRAND_CATEGORY_MISMATCH",
    );
  }
}

async function assertSlugAvailable(slug: string, excludeId?: number) {
  const existing = await productsRepository.findBySlug(slug);
  if (existing && existing.id !== excludeId) {
    throw new ApiError(409, "ეს slug უკვე გამოყენებულია");
  }
}

// Validates the submitted attribute values against the attributes that
// actually apply to this category (itself + inherited ancestors), checks the
// populated value column matches the attribute's valueType, verifies
// SELECT options belong to their attribute, and confirms every
// attribute marked `required` in that set has a value.
async function buildAttributeValueWriteData(
  categoryId: number,
  values: ProductAttributeValueInput[],
) {
  const applicableCategoryIds = await resolveAttributeCategoryIds(categoryId);
  const applicableAttributes = await attributesRepository.findMany(applicableCategoryIds);
  const applicableById = new Map(applicableAttributes.map((attribute) => [attribute.id, attribute]));

  const submittedByAttributeId = new Map(values.map((value) => [value.attributeId, value]));

  for (const [attributeId, value] of submittedByAttributeId) {
    const attribute = applicableById.get(attributeId);
    if (!attribute) {
      throw new ApiError(
        400,
        `მითითებული მახასიათებელი (#${attributeId}) არ ეკუთვნის ამ კატეგორიას`,
      );
    }

    if (attribute.valueType === "SELECT") {
      if (value.optionId == null) {
        throw new ApiError(400, `"${attribute.nameKa}" საჭიროებს არჩეულ მნიშვნელობას`);
      }
      const option = await attributeOptionsRepository.findById(value.optionId);
      if (!option || option.attributeId !== attributeId) {
        throw new ApiError(400, `მითითებული მნიშვნელობა არ ეკუთვნის "${attribute.nameKa}"-ს`);
      }
    }
  }

  for (const attribute of applicableAttributes) {
    if (!attribute.required) continue;
    const value = submittedByAttributeId.get(attribute.id);
    const hasValue =
      value != null &&
      (value.valueText != null ||
        value.valueNumber != null ||
        value.valueBoolean != null ||
        value.optionId != null);
    if (!hasValue) {
      throw new ApiError(400, `"${attribute.nameKa}" სავალდებულო ველია`);
    }
  }

  return values
    .filter((value) => applicableById.has(value.attributeId))
    .map((value) => ({
      attributeId: value.attributeId,
      valueText: value.valueText ?? null,
      valueNumber: value.valueNumber ?? null,
      valueBoolean: value.valueBoolean ?? null,
      optionId: value.optionId ?? null,
    }));
}

// A product is compatible with a vehicle if either: it has an explicit
// ProductFitment row for it, or one of its ProductFitmentRule rows matches —
// an "ALL" rule (always), a "CATEGORY" rule whose category is the vehicle's
// own category or one of its ancestors, or a "SPEC" rule whose field/value
// matches the vehicle's actual spec. Resolved once here (where the vehicle's
// own category/specs are looked up) into a plain Prisma.ProductWhereInput,
// so products.repository.ts can just AND it in without knowing any of this.
// Exported for reuse by getProductDetail below — filters a product's
// buyTogether companions down to ones compatible with the customer's
// selected vehicle, instead of always showing every configured companion.
//
// Products in a category with vehicle fitment switched off (e.g. helmets —
// see Category.vehicleFitmentEnabled) are never "compatible" here, even with
// leftover fitment rows/rules: this answers "which parts fit this vehicle"
// (the compatible-products page, the "my vehicle" filter, popular for your
// vehicle, the checkout check). Callers that only NARROW a list by vehicle
// (recommendations, buy-together) wrap it in includeVehicleIndependent
// instead, so those products aren't dropped just because a vehicle is
// selected.
export async function buildVehicleCompatibilityWhere(
  vehicleCatalogId: number,
): Promise<Prisma.ProductWhereInput> {
  const [vehicle, fitmentDisabledCategoryIds] = await Promise.all([
    vehicleCatalogRepository.findById(vehicleCatalogId),
    getVehicleFitmentDisabledCategoryIds(),
  ]);
  const excludeFitmentDisabled = (where: Prisma.ProductWhereInput): Prisma.ProductWhereInput =>
    fitmentDisabledCategoryIds.size > 0
      ? { AND: [where, { categoryId: { notIn: [...fitmentDisabledCategoryIds] } }] }
      : where;

  if (!vehicle) {
    // Unknown id — fall back to the exact-match clause alone, which simply
    // (and correctly) returns nothing.
    return excludeFitmentDisabled({ fitments: { some: { vehicleCatalogId } } });
  }

  const ancestorCategoryIds = await resolveCategoryAndAncestorIds(vehicle.model.category.id);

  const specFieldValues: { field: VehicleSpecField; value: number | null }[] = [
    { field: "FUEL_TYPE", value: vehicle.fuelType?.id ?? null },
    { field: "TRANSMISSION_TYPE", value: vehicle.transmissionType?.id ?? null },
    { field: "COOLING_TYPE", value: vehicle.coolingType?.id ?? null },
    { field: "FINAL_DRIVE_TYPE", value: vehicle.finalDriveType?.id ?? null },
    { field: "DRIVE_TYPE", value: vehicle.driveType?.id ?? null },
    { field: "START_TYPE", value: vehicle.startType?.id ?? null },
    { field: "POWERTRAIN_TYPE", value: vehicle.powertrainType?.id ?? null },
  ];
  const specOr = specFieldValues
    .filter((entry): entry is { field: VehicleSpecField; value: number } => entry.value != null)
    .map((entry) => ({
      type: "SPEC" as const,
      specField: entry.field,
      specLookupItemId: entry.value,
    }));

  return excludeFitmentDisabled({
    OR: [
      { fitments: { some: { vehicleCatalogId } } },
      { fitmentRules: { some: { type: "ALL" } } },
      { fitmentRules: { some: { type: "CATEGORY", categoryId: { in: ancestorCategoryIds } } } },
      ...(specOr.length > 0 ? [{ fitmentRules: { some: { OR: specOr } } }] : []),
    ],
  });
}

// For narrowing an existing list by the selected vehicle (recommendations,
// buy-together companions): compatible products PLUS every product in a
// fitment-disabled category, which fits any vehicle.
export async function includeVehicleIndependent(
  compatibilityWhere: Prisma.ProductWhereInput,
): Promise<Prisma.ProductWhereInput> {
  const fitmentDisabledCategoryIds = await getVehicleFitmentDisabledCategoryIds();
  return fitmentDisabledCategoryIds.size > 0
    ? { OR: [compatibilityWhere, { categoryId: { in: [...fitmentDisabledCategoryIds] } }] }
    : compatibilityWhere;
}

// Homepage sliders (on-sale/popular) hit these with the exact same
// {onSale, limit} or {limit} shape on essentially every guest visit — the
// ranking barely changes minute-to-minute, so a TTL cache (see lib/cache.ts)
// avoids re-running the ranking query and its follow-up findByIds on every
// single homepage load. Minutes, not seconds (default 5, see
// getHomepageCacheTtlMinutes): this is a low-traffic, regional (Georgian
// motorcycle-market) storefront, so a short TTL would mostly just expire
// between visits and rarely get reused — a longer window actually gets hit,
// at the cost of a new discount/order taking up to the TTL to show up on the
// homepage (product/cart/checkout pages are unaffected — they never read
// from this cache).

// True only for the homepage's specific "on-sale, nothing else" access
// pattern (see getOnSaleProductsFromServer on the frontend) — every other
// filter combination (category browsing, search, admin panel) still goes
// straight to the DB, since caching a near-infinite combination of filters
// wouldn't pay for itself. Also excludes page/pageSize/sortBy/categoryIds:
// without these, a paginated storefront call sharing the same {onSale: true}
// shape (e.g. getShopProductsPageFromServer's /shop?onSale=true grid, which
// always sends page/pageSize/sortBy) collided with this same cache key and
// got served the *unbounded, unpaginated* cached array back as if it were
// "page 1" — silently breaking pagination, sorting, and category filtering
// on that page for up to the cache TTL.
// The free-form where slot buildWhere ANDs in (named for its first user,
// vehicle compatibility): every extra condition a query carries — vehicle
// fit, current season, collection membership — combined into one clause.
function combineWhere(
  ...clauses: (Prisma.ProductWhereInput | undefined)[]
): Prisma.ProductWhereInput | undefined {
  const present = clauses.filter((clause): clause is Prisma.ProductWhereInput => clause != null);
  if (present.length === 0) return undefined;
  return present.length === 1 ? present[0] : { AND: present };
}

function isCacheableOnSaleQuery(query: ProductListQuery): boolean {
  return (
    query.onSale === true &&
    query.categoryId == null &&
    query.categoryIds == null &&
    query.vehicleCatalogId == null &&
    query.search == null &&
    query.brandIds == null &&
    query.priceMin == null &&
    query.priceMax == null &&
    query.bulkDiscountEventId == null &&
    query.collectionId == null &&
    query.featured == null &&
    query.seasonal == null &&
    query.attributeFilters == null &&
    query.adminFilters == null &&
    query.page == null &&
    query.pageSize == null &&
    query.sortBy == null
  );
}

// total/page/pageSize are real (DB-backed) whenever the caller is paginated
// — the admin list (always) or a storefront browse/search that explicitly
// sent page/pageSize. Every other caller (homepage sliders, recommendations,
// any `limit`-only request) gets total = items.length, page = 1, so the
// shape stays uniform without carrying real pagination info there.
// Backs ShopAllProductsPage.tsx's category-checkbox facet list — the same
// 4 filters getShopProductsFromServer is called with today, but this
// replaces that unbounded full-product-row fetch (used only to re-derive
// this exact distinct-category list client-side) with a query that returns
// one lean ref row per category directly.
export async function listProductCategoryFacets(query: {
  categoryId?: number;
  vehicleCatalogId?: number;
  brandIds?: number[];
  onSale?: boolean;
  bulkDiscountEventId?: number;
  collectionId?: number;
  search?: string;
}) {
  const categoryIds =
    query.categoryId != null ? await resolveCategoryAndDescendantIds(query.categoryId) : undefined;
  const vehicleCompatibilityWhere = combineWhere(
    query.vehicleCatalogId != null ? await buildVehicleCompatibilityWhere(query.vehicleCatalogId) : undefined,
    query.collectionId != null ? await buildCollectionProductWhere(query.collectionId) : undefined,
  );
  const searchIds =
    query.search != null
      ? await productsRepository.findSearchRankedIds(query.search, undefined, { categoryIds, activeOnly: true })
      : undefined;
  const rows = await productsRepository.findDistinctCategoryFacets({
    categoryIds,
    vehicleCompatibilityWhere,
    searchIds,
    brandIds: query.brandIds,
    onSale: query.onSale,
    bulkDiscountEventId: query.bulkDiscountEventId,
  });
  return rows.map(toNamedRef);
}

// Backs ProductShopPage.tsx's brand-checkbox facet list — the single filter
// getProductsFromServer(category.id) is called with today (per-category
// browse, unlike ShopAllProductsPage's cross-category one above), replacing
// that unbounded full-product-row fetch with a lean per-brand query.
export async function listProductBrandFacets(query: { categoryId?: number }) {
  const categoryIds =
    query.categoryId != null ? await resolveCategoryAndDescendantIds(query.categoryId) : undefined;
  return productsRepository.findDistinctBrandFacets({ categoryIds });
}

// The admin product picker: with `q`, the best matches by the same ranked,
// typo-tolerant search as the shop (findSearchRankedIds); without, the
// newest products — so an empty search box still shows something.
export async function searchProductsForPicker(query: { q?: string; limit: number; excludeId?: number }) {
  const q = query.q?.trim();
  let rows;
  if (q) {
    const rankedIds = await productsRepository.findSearchRankedIds(q, query.limit + 1);
    const rank = new Map(rankedIds.map((id, index) => [id, index]));
    rows = (await productsRepository.findPickerRows({ ids: rankedIds, excludeId: query.excludeId, take: query.limit }))
      .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
      .slice(0, query.limit);
  } else {
    rows = await productsRepository.findPickerRows({ excludeId: query.excludeId, take: query.limit });
  }
  return rows.map((row) => ({ id: row.id, name: row.nameKa, categoryName: row.category.nameKa }));
}

// Live counts for the shop filter sidebar under the shopper's current
// filters (ProductShopPage refetches them as filters change) — "faceted"
// the usual way: each facet is counted with every OTHER filter applied but
// not its own, so picking one brand still shows how many products every
// other brand would add, and an attribute's options keep their counts
// while one of them is ticked. Queries: one for brands, one for all
// attributes, plus one per attribute that currently has a filter.
// Of the given products, the ids that fit the vehicle — the same
// compatibility rules as the "my vehicle" filter (fitments, fitment rules,
// vehicle-independent categories excluded).
export async function listFittingProductIds(vehicleCatalogId: number, productIds: number[]) {
  const vehicleCompatibilityWhere = await buildVehicleCompatibilityWhere(vehicleCatalogId);
  return productsRepository.findIds({ vehicleCompatibilityWhere, searchIds: productIds });
}

export async function getProductFacetCounts(query: ProductListQuery) {
  const categoryIds =
    query.categoryId != null ? await resolveCategoryAndDescendantIds(query.categoryId) : query.categoryIds;
  const vehicleCompatibilityWhere = combineWhere(
    query.vehicleCatalogId != null ? await buildVehicleCompatibilityWhere(query.vehicleCatalogId) : undefined,
    query.collectionId != null ? await buildCollectionProductWhere(query.collectionId) : undefined,
  );
  // Only the categoryId subtree narrows the search pool here — the
  // categoryIds checkboxes are themselves a facet these counts must ignore.
  const searchIds =
    query.search != null
      ? await productsRepository.findSearchRankedIds(query.search, undefined, {
          categoryIds: query.categoryId != null ? categoryIds : undefined,
          activeOnly: true,
        })
      : undefined;
  const base = { categoryIds, vehicleCompatibilityWhere, searchIds, priceMin: query.priceMin, priceMax: query.priceMax };
  const attributeFilters = query.attributeFilters ?? {};
  const filteredAttributeIds = [
    ...new Set([
      ...(attributeFilters.selectFilters ?? []).map((filter) => filter.attributeId),
      ...(attributeFilters.booleanAttributeIds ?? []),
    ]),
  ];
  const withoutAttribute = (attributeId: number) => ({
    selectFilters: attributeFilters.selectFilters?.filter((filter) => filter.attributeId !== attributeId),
    booleanAttributeIds: attributeFilters.booleanAttributeIds?.filter((id) => id !== attributeId),
    numberRanges: attributeFilters.numberRanges,
  });

  const [brandRows, allAttributeRows, ownFilterRows] = await Promise.all([
    productsRepository.countBrandFacets({ ...base, attributeFilters }),
    productsRepository.countAttributeFacets({ ...base, brandIds: query.brandIds, attributeFilters }),
    Promise.all(
      filteredAttributeIds.map((attributeId) =>
        productsRepository.countAttributeFacets(
          { ...base, brandIds: query.brandIds, attributeFilters: withoutAttribute(attributeId) },
          [attributeId],
        ),
      ),
    ),
  ]);

  // A filtered attribute's own counts come from its "without me" query.
  const filtered = new Set(filteredAttributeIds);
  const attributeRows = [
    ...allAttributeRows.filter((row) => !filtered.has(row.attributeId)),
    ...ownFilterRows.flat(),
  ];
  return {
    brands: brandRows
      .filter((row) => row.productBrandId != null)
      .map((row) => ({ id: row.productBrandId!, count: row._count._all })),
    options: attributeRows
      .filter((row) => row.optionId != null)
      .map((row) => ({ attributeId: row.attributeId, optionId: row.optionId!, count: row._count._all })),
    booleans: attributeRows
      .filter((row) => row.optionId == null && row.valueBoolean === true)
      .map((row) => ({ attributeId: row.attributeId, count: row._count._all })),
  };
}

export async function listProducts(query: ProductListQuery) {
  const cacheKey = isCacheableOnSaleQuery(query) ? `products:onSale:${query.limit ?? "all"}` : null;
  if (cacheKey) {
    const cached = cache.get<Awaited<ReturnType<typeof toCardResponse>>[]>(cacheKey);
    if (cached) return { items: cached, total: cached.length, page: 1, pageSize: cached.length || 1 };
  }

  // categoryId (one category + its descendants) and categoryIds (an
  // arbitrary exact-match set — ShopAllProductsPage's checkbox facet) are
  // mutually exclusive filters; categoryId wins if a caller somehow sent
  // both.
  const categoryIds =
    query.categoryId != null
      ? await resolveCategoryAndDescendantIds(query.categoryId)
      : query.categoryIds;
  const compatibilityWhere =
    query.vehicleCatalogId != null
      ? await buildVehicleCompatibilityWhere(query.vehicleCatalogId)
      : undefined;
  // Seasonal carousel filter, ANDed through the same free-form where slot
  // as vehicle compatibility (buildWhere just ANDs it in).
  const seasonalWhere: Prisma.ProductWhereInput | undefined = query.seasonal
    ? { attributeValues: { some: { option: { key: currentSeasonKey() } } } }
    : undefined;
  const vehicleCompatibilityWhere = combineWhere(
    compatibilityWhere,
    seasonalWhere,
    query.collectionId != null ? await buildCollectionProductWhere(query.collectionId) : undefined,
  );
  // Resolved to a ranked id list first (see findSearchRankedIds) so
  // buildWhere can AND it together with every other structured filter, the
  // same way buildVehicleCompatibilityWhere's output is threaded through.
  const searchIds =
    query.search != null
      ? await productsRepository.findSearchRankedIds(query.search, query.limit, {
          categoryIds,
          // The admin list shows inactive products too.
          activeOnly: query.adminFilters == null,
        })
      : undefined;

  // The admin panel (AdminFilterPanel, which always sends adminFilters)
  // fetches one server-paginated page (page/pageSize below) of the filtered
  // result set — see productsRepository.findManyForAdmin's comment for why
  // that path uses a lean projection instead of the storefront card
  // select. Each variant's discounts are backfilled as empty right after the
  // fetch purely to satisfy toCardResponse's shape — nothing reads
  // activeDiscount off an admin-list row (the admin detail modal fetches
  // full per-product data separately), so it ending up null is harmless.
  const isAdminList = query.adminFilters != null;
  // The storefront shop pages (see frontend's useServerPagination callers)
  // opt into real pagination by sending page/pageSize; every other
  // storefront caller (homepage sliders, recommendations, "on sale" pages)
  // never sends either, so this stays false for them and their pre-existing
  // `limit`-only, no-skip behavior is untouched below.
  const isCustomerPaginated = !isAdminList && (query.page != null || query.pageSize != null);
  const { page, pageSize, skip, take } = resolvePage(query);

  if (isAdminList) {
    const adminCountFilters = {
      categoryIds,
      brandIds: query.brandIds,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      onSale: query.onSale,
      bulkDiscountEventId: query.bulkDiscountEventId,
      featured: query.featured,
      attributeFilters: query.attributeFilters,
      adminFilters: query.adminFilters,
    };
    const [adminRows, adminTotal] = await Promise.all([
      productsRepository.findManyForAdmin({ ...adminCountFilters, skip, take }),
      productsRepository.countForAdmin(adminCountFilters),
    ]);
    const rows = adminRows.map((row) => ({
      ...row,
      variants: row.variants.map((variant) => ({
        ...variant,
        discounts: [] as DiscountSummaryRow[],
      })),
    }));
    const result = await Promise.all(rows.map(toCardResponse));
    return { items: result, total: adminTotal, page, pageSize };
  }

  if (isCustomerPaginated) {
    const filters = {
      categoryIds,
      vehicleCompatibilityWhere,
      searchIds,
      brandIds: query.brandIds,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      onSale: query.onSale,
      bulkDiscountEventId: query.bulkDiscountEventId,
      featured: query.featured,
      attributeFilters: query.attributeFilters,
    };

    // Price sort orders by the price the card shows (discounted if on sale
    // — see findIdsOrderedByDisplayedPrice), not the bare regular price, so
    // the list reads as sorted to the shopper. Ids of the whole filtered set
    // (cheap), Postgres orders them and returns just this page, and only that
    // page's ~pageSize card rows are loaded. `total` stays exact.
    if (query.sortBy === "price-asc" || query.sortBy === "price-desc") {
      const matchingIds = await productsRepository.findIds(filters);
      const pageIds = await productsRepository.findIdsOrderedByDisplayedPrice(
        matchingIds,
        query.sortBy === "price-asc" ? "asc" : "desc",
        skip,
        take,
      );
      const rows = await productsRepository.findByIds(pageIds);
      const rowById = new Map(rows.map((row) => [row.id, row]));
      const pageRows = pageIds
        .map((id) => rowById.get(id))
        .filter((row): row is NonNullable<typeof row> => row != null);
      const result = await Promise.all(pageRows.map(toCardResponse));
      return { items: result, total: matchingIds.length, page, pageSize };
    }

    // Default ("newest") sort: a plain DB skip/take + a matching count(),
    // both honoring searchIds (an id-in filter, not a relevance re-sort —
    // see the module comment above on why relevance is never actually
    // surfaced to the shopper today). `paginate: true` overrides findMany's
    // legacy "suppress skip/take whenever searchIds is set" behavior.
    const [rows, total] = await Promise.all([
      productsRepository.findMany({ ...filters, skip, limit: take, paginate: true }),
      productsRepository.count(filters),
    ]);
    const result = await Promise.all(rows.map(toCardResponse));
    return { items: result, total, page, pageSize };
  }

  // Legacy, non-paginated customer path (homepage sliders, recommendations,
  // any caller that only ever sent `limit`). Without a `limit` this used to
  // return the WHOLE catalog as full card rows to any anonymous caller —
  // capped now; the sitemap has its own lean endpoint (listProductSitemapEntries).
  const legacyLimit = query.limit ?? UNPAGINATED_LIST_MAX;
  const legacyFilters = {
    categoryIds,
    vehicleCompatibilityWhere,
    searchIds,
    brandIds: query.brandIds,
    priceMin: query.priceMin,
    priceMax: query.priceMax,
    onSale: query.onSale,
    bulkDiscountEventId: query.bulkDiscountEventId,
    featured: query.featured,
    attributeFilters: query.attributeFilters,
  };

  let result: Awaited<ReturnType<typeof toCardResponse>>[];
  if (searchIds == null) {
    const rows = await productsRepository.findMany({ ...legacyFilters, limit: legacyLimit });
    result = await Promise.all(rows.map(toCardResponse));
  } else {
    // Search with a limit (e.g. the header suggestions, 5 rows): narrow the
    // ranked candidate pool (up to ~200 ids) by the other filters as ids
    // only, keep the best `limit` in relevance order, and load card rows
    // just for those — not a full card row for every candidate. (`id: {in}`
    // doesn't preserve order, hence the re-sort.)
    const rankById = new Map(searchIds.map((id, index) => [id, index]));
    const matchingIds = await productsRepository.findIds(legacyFilters);
    const topIds = matchingIds
      .sort((a, b) => (rankById.get(a) ?? 0) - (rankById.get(b) ?? 0))
      .slice(0, legacyLimit);
    const rows = await productsRepository.findByIds(topIds);
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const ranked = topIds
      .map((id) => rowById.get(id))
      .filter((row): row is NonNullable<typeof row> => row != null);
    result = await Promise.all(ranked.map(toCardResponse));
  }

  if (cacheKey) cache.set(cacheKey, result, (await getHomepageCacheTtlMinutes()) * 60_000);
  return { items: result, total: result.length, page: 1, pageSize: result.length || 1 };
}

// Homepage "popular products" slider — see
// productsRepository.findPopularProductIds for the ranking logic; this just
// re-fetches full card rows for the ranked ids and preserves their order
// (findByIds/`in` queries don't). Cached the same way and for the same
// reason as listProducts' on-sale path above.
export async function listPopularProducts(limit: number) {
  const cacheKey = `products:popular:${limit}`;
  const cached = cache.get<Awaited<ReturnType<typeof toCardResponse>>[]>(cacheKey);
  if (cached) return cached;

  const rankedIds = await productsRepository.findPopularProductIds(limit);
  if (rankedIds.length === 0) return [];

  const rows = await productsRepository.findByIds(rankedIds);
  const rowById = new Map(rows.map((row) => [row.id, row]));
  const result = await Promise.all(
    rankedIds
      .map((id) => rowById.get(id))
      .filter((row): row is NonNullable<typeof row> => row != null)
      .map((row) => toCardResponse(row)),
  );

  cache.set(cacheKey, result, (await getHomepageCacheTtlMinutes()) * 60_000);
  return result;
}

// Checkout's "check compatibility" widget — same buildVehicleCompatibilityWhere
// + findIdsMatchingWhere combo getProductDetail already uses for buyTogether
// companions, just exposed directly for an arbitrary caller-supplied id set
// (the shopper's cart) instead of one product's fixed companion list.
export async function checkProductsCompatibility(productIds: number[], vehicleCatalogId: number) {
  const where = await buildVehicleCompatibilityWhere(vehicleCatalogId);
  const rows = await productsRepository.findIdsMatchingWhere(productIds, where);
  return rows.map((row) => row.id);
}

export async function getProduct(id: number) {
  const row = await productsRepository.findById(id);
  if (!row) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა", "PRODUCT_NOT_FOUND");
  }
  return toResponse(row);
}

// Upper bound for a list request that sent neither page/pageSize nor limit.
export const UNPAGINATED_LIST_MAX = 1000;

// The sitemap's product URLs — just what a URL needs (category slug +
// product slug) and lastModified, for every listable product (≥1 active
// variant, same rule as the storefront lists). Replaces the sitemap pulling
// the whole catalog as full product cards.
export function listProductSitemapEntries() {
  return productsRepository.findSitemapEntries();
}

// The "ერთად შეძენა" bundle's size: the admin-curated companions first,
// then tag companions fill the free slots.
const BUY_TOGETHER_MAX = 4;
// How many ranked tag candidates to pull before the eligibility filter.
const TAG_COMPANION_POOL = 40;

// Tag-based buy-together companions (see tagsRepository.
// findCompanionCandidateIds for the ranking): of the ranked candidates,
// only ones that are in stock (an active variant with stock), buyable on
// the site (Category.onlinePurchaseEnabled) and — when a vehicle is
// selected — fit it (or are vehicle-independent). Not cached: one indexed
// query per product page, and tag edits show up immediately.
async function findTagCompanions(
  productId: number,
  categoryId: number,
  options: { excludeIds: number[]; limit: number; compatWhere?: Prisma.ProductWhereInput },
) {
  if (options.limit <= 0) return [];
  const ranked = await tagsRepository.findCompanionCandidateIds(productId, categoryId, TAG_COMPANION_POOL);
  if (ranked.length === 0) return [];
  const rankedIds = ranked.map((row) => row.id);

  const blockedCategoryIds = await getOnlinePurchaseBlockedCategoryIds();
  const eligibilityWhere: Prisma.ProductWhereInput = {
    AND: [
      { variants: { some: { isActive: true, stockQuantity: { gt: 0 } } } },
      ...(blockedCategoryIds.size > 0 ? [{ categoryId: { notIn: [...blockedCategoryIds] } }] : []),
      ...(options.compatWhere ? [options.compatWhere] : []),
    ],
  };
  const eligible = await productsRepository.findIdsMatchingWhere(rankedIds, eligibilityWhere);
  const pickedIds = pickTagCompanionIds(
    rankedIds,
    new Set(eligible.map((row) => row.id)),
    new Set(options.excludeIds),
    options.limit,
  );
  if (pickedIds.length === 0) return [];

  const rows = await productsRepository.findByIds(pickedIds);
  const rowById = new Map(rows.map((row) => [row.id, row]));
  return Promise.all(
    pickedIds
      .map((id) => rowById.get(id))
      .filter((row): row is NonNullable<typeof row> => row != null)
      .map((row) => toCardResponse(row)),
  );
}

export async function getProductDetail(slug: string, vehicleCatalogId?: number) {
  const row = await productsRepository.findDetailBySlug(slug);
  // findDetailBySlug already excludes inactive variants (see
  // storefrontDetailInclude) — a product left with none has nothing
  // purchasable, so it 404s the same as a genuinely nonexistent slug rather
  // than rendering an empty/priceless detail page.
  if (!row || row.variants.length === 0) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა", "PRODUCT_NOT_FOUND");
  }

  // Not awaited: the page shouldn't wait on (or fail because of) a counter.
  productsRepository.incrementViewCount(row.id).catch(() => {});

  // Independent — built side by side, not one after the other.
  const [response, compatWhere] = await Promise.all([
    toDetailResponse(row),
    vehicleCatalogId != null
      ? buildVehicleCompatibilityWhere(vehicleCatalogId).then(includeVehicleIndependent)
      : Promise.resolve(undefined),
  ]);

  // Narrow the curated buyTogether companions down to ones actually
  // compatible with the shopper's selected vehicle — a companion attached
  // to the anchor can still legitimately not fit every vehicle the anchor
  // itself fits (e.g. an oil that fits every sport bike, paired with a
  // filter that only fits some of them).
  let curated = response.buyTogether;
  if (compatWhere && curated.length > 0) {
    const compatibleIds = await productsRepository.findIdsMatchingWhere(
      curated.map((product) => product.id),
      compatWhere,
    );
    const compatibleIdSet = new Set(compatibleIds.map((idRow) => idRow.id));
    curated = curated.filter((product) => compatibleIdSet.has(product.id));
  }

  // Free slots filled by tag companions (same vehicle filter).
  const tagCompanions = await findTagCompanions(row.id, row.category.id, {
    excludeIds: curated.map((product) => product.id),
    limit: BUY_TOGETHER_MAX - curated.length,
    compatWhere,
  });

  return { ...response, buyTogether: [...curated, ...tagCompanions] };
}

// Admin "full view" counterpart to getProductDetail — unlike that
// customer-facing version, this never increments viewCount (an admin
// opening the detail modal isn't a real customer visit) and never narrows
// buyTogether by vehicle compatibility (the admin manages the full
// configured list, not a shopper's filtered view of it).
export async function getProductDetailAdmin(id: number) {
  const row = await productsRepository.findDetailById(id);
  if (!row) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა");
  }

  const variantIds = row.variants.map((variant) => variant.id);
  const [response, sales] = await Promise.all([
    toDetailResponse(row),
    productsRepository.findSalesSummary(variantIds),
  ]);

  return { ...response, sales };
}

export async function createProduct(input: CreateProductInput) {
  await assertCategoryExists(input.categoryId);
  if (input.productBrandId != null) {
    await assertProductBrandFitsCategory(input.productBrandId, input.categoryId);
  }
  await assertSlugAvailable(input.slug);

  const attributeWriteData = await buildAttributeValueWriteData(
    input.categoryId,
    input.attributeValues ?? [],
  );

  // Product row + its attribute values in ONE transaction — a failure
  // half-way used to leave a product without its attributes.
  const row = await runUniqueCheckedWrite(
    () =>
      prisma.$transaction(async (tx) => {
        const created = await productsRepository.create(
          {
        categoryId: input.categoryId,
        productBrandId: input.productBrandId ?? null,
        nameKa: input.name.ka,
        nameEn: input.name.en,
        nameRu: input.name.ru,
        slug: input.slug,
        metaTitleKa: input.metaTitleKa ?? null,
        metaTitleEn: input.metaTitleEn ?? null,
        metaTitleRu: input.metaTitleRu ?? null,
        metaDescriptionKa: input.metaDescriptionKa ?? null,
        metaDescriptionEn: input.metaDescriptionEn ?? null,
        metaDescriptionRu: input.metaDescriptionRu ?? null,
        descriptionKa: input.descriptionKa ?? null,
        descriptionEn: input.descriptionEn ?? null,
        descriptionRu: input.descriptionRu ?? null,
        isFeaturedOnHomepage: input.isFeaturedOnHomepage ?? false,
          },
          tx,
        );
        if (attributeWriteData.length > 0) {
          await productsRepository.replaceAttributeValues(tx, created.id, attributeWriteData);
        }
        return created;
      }),
    "slug",
    "ეს slug უკვე გამოყენებულია",
  );

  invalidateCategoryItemCounts();
  return getProduct(row.id);
}

export async function updateProduct(id: number, input: UpdateProductInput) {
  const existing = await productsRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა");
  }

  // Category is fixed after creation. Changing it would leave the
  // product's attribute values validated against a category schema that no
  // longer applies — reconciling that automatically (drop values the new
  // category doesn't define, re-require whatever it does) is exactly the
  // class of bug two independent audits flagged here (required attributes
  // never re-validated against the new category on a category-only edit).
  // Rather than build that reconciliation, category changes are simply not
  // allowed on an existing product — an admin who needs a different
  // category creates a new product with it instead.
  if (input.categoryId !== undefined && input.categoryId !== existing.category.id) {
    throw new ApiError(
      400,
      "პროდუქტის კატეგორიის შეცვლა შეუძლებელია — საჭიროების შემთხვევაში დაამატეთ ახალი პროდუქტი სწორი კატეგორიით",
      "PRODUCT_CATEGORY_CHANGE_NOT_ALLOWED",
    );
  }
  // Only when the brand changes: a product saved before this rule (or whose
  // brand later lost the category link) can still be edited without first
  // being forced onto another brand.
  if (input.productBrandId && input.productBrandId !== existing.productBrand?.id) {
    await assertProductBrandFitsCategory(input.productBrandId, existing.category.id);
  }
  if (input.slug !== undefined && input.slug !== existing.slug) {
    await assertSlugAvailable(input.slug, id);
  }

  const effectiveCategoryId = input.categoryId ?? existing.category.id;

  // Validated before anything is written.
  const attributeWriteData =
    input.attributeValues !== undefined
      ? await buildAttributeValueWriteData(effectiveCategoryId, input.attributeValues)
      : null;
  const slugRenamed = input.slug !== undefined && input.slug !== existing.slug;

  // Attributes, the product row and the old-slug redirect in ONE
  // transaction. They used to be three separate writes: a slug conflict on
  // the row update left the attributes already replaced, and a failed
  // redirect write left the old URLs dead after a rename.
  await runUniqueCheckedWrite(
    () =>
      prisma.$transaction(async (tx) => {
        if (attributeWriteData) {
          await productsRepository.replaceAttributeValues(tx, id, attributeWriteData);
        }
        await productsRepository.update(
          id,
          {
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.productBrandId !== undefined ? { productBrandId: input.productBrandId } : {}),
        ...(input.name !== undefined
          ? { nameKa: input.name.ka, nameEn: input.name.en, nameRu: input.name.ru }
          : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.metaTitleKa !== undefined ? { metaTitleKa: input.metaTitleKa } : {}),
        ...(input.metaTitleEn !== undefined ? { metaTitleEn: input.metaTitleEn } : {}),
        ...(input.metaTitleRu !== undefined ? { metaTitleRu: input.metaTitleRu } : {}),
        ...(input.metaDescriptionKa !== undefined ? { metaDescriptionKa: input.metaDescriptionKa } : {}),
        ...(input.metaDescriptionEn !== undefined ? { metaDescriptionEn: input.metaDescriptionEn } : {}),
        ...(input.metaDescriptionRu !== undefined ? { metaDescriptionRu: input.metaDescriptionRu } : {}),
        ...(input.descriptionKa !== undefined ? { descriptionKa: input.descriptionKa } : {}),
        ...(input.descriptionEn !== undefined ? { descriptionEn: input.descriptionEn } : {}),
        ...(input.descriptionRu !== undefined ? { descriptionRu: input.descriptionRu } : {}),
        ...(input.isFeaturedOnHomepage !== undefined
          ? { isFeaturedOnHomepage: input.isFeaturedOnHomepage }
          : {}),
          },
          tx,
        );
        // Old URL keeps working — 301 to the new slug (see slug-redirects).
        if (slugRenamed) {
          await recordSlugRenameInTransaction(tx, "PRODUCT", id, existing.slug, input.slug!);
        }
      }),
    "slug",
    "ეს slug უკვე გამოყენებულია",
  );

  invalidateCategoryItemCounts();
  return getProduct(id);
}

export async function setProductImage(id: number, file: Express.Multer.File) {
  const existing = await productsRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა");
  }

  const imageUrl = await saveUploadedImage("products", file);
  const row = await productsRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function deleteProduct(id: number) {
  const existing = await productsRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა");
  }

  // Collected *before* the delete below — it cascades away every
  // ProductVariant (and with it, ProductVariantImage) row, so this is the
  // last point these URLs are still readable. adminProductSummaryInclude
  // (productsRepository.findById's include) doesn't carry variant images,
  // hence the dedicated lookup instead of reusing `existing`.
  const variantImages = await productVariantImagesRepository.findByProductId(id);

  try {
    await productsRepository.delete(id);
    invalidateCategoryItemCounts();
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ApiError(
        400,
        "ეს პროდუქტი გამოიყენება სხვა ჩანაწერებში (მაგ. გასაყიდი ვარიანტები), ჯერ წაშალეთ დამოკიდებული ჩანაწერები",
      );
    }
    throw error;
  }

  void deleteUploadedImage(existing.imageUrl);
  for (const image of variantImages) {
    void deleteUploadedImage(image.imageUrl);
  }
}

// Contract checks: the mappers above must return exactly what
// products.schema.ts documents — the frontend's Product/ProductDetail types
// are generated from those schemas (see lib/response-contract.ts).
type _ProductCardResponseContract = Expect<ResponseMatches<
  Awaited<ReturnType<typeof toCardResponse>>,
  z.infer<typeof productCardResponseSchema>
>>;
type _ProductResponseContract = Expect<ResponseMatches<
  Awaited<ReturnType<typeof toResponse>>,
  z.infer<typeof productResponseSchema>
>>;
type _ProductDetailResponseContract = Expect<ResponseMatches<
  Awaited<ReturnType<typeof getProductDetail>>,
  z.infer<typeof productDetailResponseSchema>
>>;
type _ProductDetailAdminResponseContract = Expect<ResponseMatches<
  Awaited<ReturnType<typeof getProductDetailAdmin>>,
  z.infer<typeof productDetailAdminResponseSchema>
>>;
