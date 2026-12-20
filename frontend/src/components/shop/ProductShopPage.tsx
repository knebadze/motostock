"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { replaceUrlQueryParams } from "@/lib/url-query-state";
import type { SelectOption } from "@/components/shared/Select";
import { Pagination, usePageHref, useServerPagination, type PagedResult } from "@/components/shared/Pagination";
import { FilterDrawer } from "@/components/shared/FilterDrawer";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import {
  getProductFacetCounts,
  listProductsPage,
  type ProductAttributeFilters,
  type ProductFacetCounts,
  type ProductListItem,
} from "@/lib/api/products";
import type { Category } from "@/lib/api/categories";
import type { CategoryFilter, CategoryFilterAttribute } from "@/lib/api/category-filters";
import type { BrandModelRef, GarageVehicle } from "@/lib/api/vehicle-catalog";
import { formatVehicleCatalogLabel } from "@/lib/format";
import { persistSelectedVehicleCookie } from "@/lib/vehicle-selection";
import { getWishlistStatus } from "@/lib/api/wishlist";
import { getCompareStatus } from "@/lib/api/compare";
import { shouldCheckWishlistStatus, shouldCheckCompareStatus } from "@/lib/api/collection-status-gate";
import { useCollectionStatusMap, lookupProductStatus } from "@/components/shared/useCollectionStatusMap";
import { ActiveFilterTags, type ActiveFilterTag } from "./ActiveFilterTags";
import { ProductFilters, type AttributeFilterState, type BrandOption } from "./ProductFilters";
import { ProductCard } from "./ProductCard";
import { ShopHero } from "./ShopHero";
import { SubcategoryFilter } from "./SubcategoryFilter";
import { ShopToolbar } from "./ShopToolbar";
import { ShopItemGrid } from "./ShopItemGrid";
import type { ViewMode } from "./ViewModeToggle";
import { VehicleFilterBar } from "@/components/garage/VehicleFilterBar";

type SortBy = "newest" | "price-asc" | "price-desc";
const SORT_VALUES: SortBy[] = ["newest", "price-asc", "price-desc"];
const FILTER_DEBOUNCE_MS = 350;

function parseSortBy(value: string): SortBy {
  return (SORT_VALUES as string[]).includes(value) ? (value as SortBy) : "newest";
}

const EMPTY_ATTRIBUTE_STATE: AttributeFilterState = {
  optionIds: [],
  booleanEnabled: false,
  numberMin: "",
  numberMax: "",
};

export function ProductShopPage({
  category,
  breadcrumbChain,
  subcategories,
  subcategoryCategoryIds,
  subcategoryCounts,
  brands,
  initialData,
  filters,
  garageVehicles,
  initialSort = "newest",
  activeVehicle = null,
  initialVehicleCatalogId = "",
  vehicleFallback = false,
}: {
  // The visitor's active garage vehicle — only passed for categories whose
  // products depend on the vehicle (Category.vehicleFitmentEnabled).
  activeVehicle?: GarageVehicle | null;
  // The vehicle the server already narrowed initialData to ("" = none).
  initialVehicleCatalogId?: string;
  // The server meant to narrow, but nothing here fits → showing all.
  vehicleFallback?: boolean;
  category: Category;
  breadcrumbChain: Category[];
  // Direct subcategories, shown as filter checkboxes (SubcategoryFilter).
  subcategories: Category[];
  // Each subcategory's id -> itself + all its descendants: picking one
  // filters by that whole subtree (categoryIds is an exact-match set).
  subcategoryCategoryIds: Record<number, number[]>;
  // Items under each subcategory — shown in the subcategory filter.
  subcategoryCounts?: Record<number, number>;
  // The distinct brands present among matching products — feeds the
  // brand-checkbox facet list. Computed server-side by a lean, dedicated
  // query (getProductBrandFacetsFromServer) instead of shipping every
  // matching product's full card data just to re-derive this list here.
  brands: BrandModelRef[];
  // Real server pagination — feeds the actual grid.
  initialData: PagedResult<ProductListItem>;
  filters: CategoryFilter[];
  garageVehicles: GarageVehicle[];
  initialSort?: string;
}) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const t = useTranslations("Shop");
  const tCommon = useTranslations("Common");
  const tErrors = useTranslations("ApiErrors");

  const [search, setSearch] = useState("");
  const [selectedSubcategoryIds, setSelectedSubcategoryIds] = useState<number[]>([]);
  const [selectedBrandIds, setSelectedBrandIds] = useState<number[]>([]);
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  // Seeded from the server: the active garage vehicle when this category
  // is vehicle-dependent and something fits it (initialData is already
  // narrowed to it) — the VehicleFilterBar above the grid turns it off.
  const [selectedVehicleCatalogId, setSelectedVehicleCatalogId] = useState(initialVehicleCatalogId);
  const filterBarVehicle =
    garageVehicles.find((vehicle) => String(vehicle.vehicleCatalog.id) === selectedVehicleCatalogId) ??
    activeVehicle;
  const [attributeFilterState, setAttributeFilterState] = useState<Record<number, AttributeFilterState>>(
    {},
  );
  const [sortBy, setSortBy] = useState<SortBy>(() => parseSortBy(initialSort));
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const { data, totalPages, loading, load } = useServerPagination(initialData);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  // One batched wishlist/compare status check for the current page's grid
  // instead of each ProductCard's own WishlistButton/CompareButton checking
  // individually — re-runs whenever the visible page/filter set changes
  // (see useCollectionStatusMap's own comment).
  const visibleProductIds = useMemo(() => data.items.map((product) => product.id), [data.items]);
  const wishlistStatus = useCollectionStatusMap(
    getWishlistStatus,
    visibleProductIds,
    [],
    shouldCheckWishlistStatus,
  );
  const compareStatus = useCollectionStatusMap(getCompareStatus, visibleProductIds, [], shouldCheckCompareStatus);

  // Brand checkboxes always reflect the category's full, unfiltered catalog
  // (not the currently-filtered result) — otherwise checked brands would
  // visually disappear as other filters narrow the list.
  const brandOptions: BrandOption[] = useMemo(
    () =>
      brands
        .map((brand) => ({ id: brand.id, label: brand.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [brands],
  );

  function updateAttributeState(attributeId: number, patch: Partial<AttributeFilterState>) {
    setAttributeFilterState((current) => ({
      ...current,
      [attributeId]: { ...(current[attributeId] ?? EMPTY_ATTRIBUTE_STATE), ...patch },
    }));
  }

  function toggleOption(attributeId: number, optionId: number) {
    const existing = attributeFilterState[attributeId] ?? EMPTY_ATTRIBUTE_STATE;
    const optionIds = existing.optionIds.includes(optionId)
      ? existing.optionIds.filter((id) => id !== optionId)
      : [...existing.optionIds, optionId];
    updateAttributeState(attributeId, { optionIds });
  }

  function toggleBoolean(attributeId: number) {
    const existing = attributeFilterState[attributeId] ?? EMPTY_ATTRIBUTE_STATE;
    updateAttributeState(attributeId, { booleanEnabled: !existing.booleanEnabled });
  }

  function handleNumberRangeChange(attributeId: number, field: "min" | "max", value: string) {
    updateAttributeState(attributeId, field === "min" ? { numberMin: value } : { numberMax: value });
  }

  const attributeFilters: ProductAttributeFilters = useMemo(() => {
    const selectFilters: { attributeId: number; optionIds: number[] }[] = [];
    const booleanAttributeIds: number[] = [];
    const numberRanges: { attributeId: number; min?: number; max?: number }[] = [];

    for (const [attributeIdText, state] of Object.entries(attributeFilterState)) {
      const attributeId = Number(attributeIdText);
      if (state.optionIds.length > 0) selectFilters.push({ attributeId, optionIds: state.optionIds });
      if (state.booleanEnabled) booleanAttributeIds.push(attributeId);
      const min = state.numberMin.trim() ? Number(state.numberMin) : undefined;
      const max = state.numberMax.trim() ? Number(state.numberMax) : undefined;
      if (min != null || max != null) numberRanges.push({ attributeId, min, max });
    }

    return { selectFilters, booleanAttributeIds, numberRanges };
  }, [attributeFilterState]);

  // The current filters, as both the product list and the live sidebar
  // counts take them.
  function currentFilterParams() {
    return {
      // Picked subcategories narrow the list to their subtrees;
      // otherwise the whole category (+ descendants).
      ...(selectedSubcategoryIds.length > 0
        ? {
            categoryIds: [...new Set(selectedSubcategoryIds.flatMap((id) => subcategoryCategoryIds[id] ?? [id]))],
          }
        : { categoryId: category.id }),
      vehicleCatalogId: selectedVehicleCatalogId ? Number(selectedVehicleCatalogId) : undefined,
      search: search.trim() || undefined,
      brandIds: selectedBrandIds.length > 0 ? selectedBrandIds : undefined,
      priceMin: priceMin.trim() ? Number(priceMin) : undefined,
      priceMax: priceMax.trim() ? Number(priceMax) : undefined,
      attributeFilters,
    };
  }

  function fetchPage(page: number) {
    return load(
      () => listProductsPage({ ...currentFilterParams(), page, pageSize: data.pageSize, sortBy }),
      (error) => toast.error(resolveApiErrorMessage(error, tErrors, t("loadProductsError"))),
    );
  }

  // Live sidebar counts (per brand / option / yes-no) under the current
  // filters — on mount too (brands have no count until then) and after
  // each filter change, debounced like the list. Only the latest response
  // is applied; on failure the sidebar keeps the counts it had.
  const [facetCounts, setFacetCounts] = useState<ProductFacetCounts | null>(null);
  const facetRequestRef = useRef(0);
  useEffect(() => {
    const request = ++facetRequestRef.current;
    const timeoutId = setTimeout(() => {
      getProductFacetCounts(currentFilterParams())
        .then((counts) => {
          if (request === facetRequestRef.current) setFacetCounts(counts);
        })
        .catch(() => {});
    }, FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    category.id,
    selectedSubcategoryIds,
    search,
    selectedBrandIds,
    priceMin,
    priceMax,
    attributeFilters,
    selectedVehicleCatalogId,
  ]);

  // Search/brand/price/attribute/sort filters all move server-side together
  // (page/sort/pagination too — see listProductsPage) — any change here
  // refetches (debounced) page 1 instead of re-filtering/re-sorting an
  // already-fetched array in the browser.
  //
  // Skips its very first run — React fires an effect after the initial
  // render too, not just on a later dependency change, so without this
  // guard a deep link like ?page=3 (SSR-rendered correctly into
  // initialData/data below) got silently overwritten by an unwanted
  // fetchPage(1) moments after mount, and the URL-sync effect below then
  // rewrote the address bar to drop the page param entirely.
  const skippedFirstFilterRun = useRef(false);
  useEffect(() => {
    if (!skippedFirstFilterRun.current) {
      skippedFirstFilterRun.current = true;
      return;
    }
    const timeoutId = setTimeout(() => fetchPage(1), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    category.id,
    selectedSubcategoryIds,
    search,
    selectedBrandIds,
    priceMin,
    priceMax,
    attributeFilters,
    selectedVehicleCatalogId,
    sortBy,
  ]);

  // Keep page/sort in the URL — they change WHICH content is visible, so each
  // combination must be its own crawlable, shareable, bookmarkable address.
  // Search/brand/price/attribute filters stay client-only state (deliberately
  // not synced here — faceted-filter combinations aren't meant to be
  // individually indexed).
  useEffect(() => {
    // history.replaceState, not router.replace — see url-query-state.ts.
    replaceUrlQueryParams({
      page: data.page > 1 ? String(data.page) : null,
      sort: sortBy !== "newest" ? sortBy : null,
    });
  }, [data.page, sortBy]);

  // Crawlable page links — same URL state the effect above mirrors.
  const getPageHref = usePageHref({ sort: sortBy !== "newest" ? sortBy : null });

  const sortOptions: SelectOption[] = [
    { value: "newest", label: t("sortNewest") },
    { value: "price-asc", label: t("sortPriceAsc") },
    { value: "price-desc", label: t("sortPriceDesc") },
  ];

  const attributesById = useMemo(() => {
    const map = new Map<number, CategoryFilterAttribute>();
    for (const filter of filters) {
      if (filter.attribute) map.set(filter.attribute.id, filter.attribute);
    }
    return map;
  }, [filters]);

  const activeTags: ActiveFilterTag[] = useMemo(() => {
    const tags: ActiveFilterTag[] = [];

    if (search.trim()) {
      tags.push({ key: "search", label: search.trim(), onRemove: () => setSearch("") });
    }

    for (const subcategoryId of selectedSubcategoryIds) {
      const subcategory = subcategories.find((item) => item.id === subcategoryId);
      if (subcategory) {
        tags.push({
          key: `subcategory-${subcategoryId}`,
          label: subcategory.name[locale],
          onRemove: () => setSelectedSubcategoryIds((current) => current.filter((id) => id !== subcategoryId)),
        });
      }
    }

    for (const brandId of selectedBrandIds) {
      const brand = brandOptions.find((option) => option.id === brandId);
      if (brand) {
        tags.push({
          key: `brand-${brandId}`,
          label: brand.label,
          onRemove: () => {
            setSelectedBrandIds((current) => current.filter((id) => id !== brandId));
          },
        });
      }
    }

    if (priceMin.trim() || priceMax.trim()) {
      tags.push({
        key: "price",
        label: `${t("priceFilterLabel")}: ${priceMin || "?"}–${priceMax || "?"}`,
        onRemove: () => {
          setPriceMin("");
          setPriceMax("");
        },
      });
    }

    if (selectedVehicleCatalogId) {
      const vehicle = garageVehicles.find(
        (item) => String(item.vehicleCatalog.id) === selectedVehicleCatalogId,
      );
      if (vehicle) {
        tags.push({
          key: "vehicle",
          label: formatVehicleCatalogLabel(vehicle.vehicleCatalog),
          onRemove: () => {
            setSelectedVehicleCatalogId("");
            persistSelectedVehicleCookie("");
          },
        });
      }
    }

    for (const [attributeIdText, state] of Object.entries(attributeFilterState)) {
      const attributeId = Number(attributeIdText);
      const attribute = attributesById.get(attributeId);
      if (!attribute) continue;

      for (const optionId of state.optionIds) {
        const option = attribute.options.find((item) => item.id === optionId);
        if (!option) continue;
        tags.push({
          key: `attr-${attributeId}-opt-${optionId}`,
          label: option.label[locale],
          onRemove: () => toggleOption(attributeId, optionId),
        });
      }

      if (state.booleanEnabled) {
        tags.push({
          key: `attr-${attributeId}-bool`,
          label: attribute.name[locale],
          onRemove: () => toggleBoolean(attributeId),
        });
      }

      if (state.numberMin.trim() || state.numberMax.trim()) {
        tags.push({
          key: `attr-${attributeId}-range`,
          label: `${attribute.name[locale]}: ${state.numberMin || "?"}–${state.numberMax || "?"}`,
          onRemove: () => {
            updateAttributeState(attributeId, { numberMin: "", numberMax: "" });
          },
        });
      }
    }

    return tags;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    search,
    selectedSubcategoryIds,
    subcategories,
    selectedBrandIds,
    brandOptions,
    priceMin,
    priceMax,
    selectedVehicleCatalogId,
    garageVehicles,
    locale,
    attributeFilterState,
    attributesById,
  ]);

  function handleClearAllFilters() {
    setSearch("");
    setSelectedSubcategoryIds([]);
    setSelectedBrandIds([]);
    setPriceMin("");
    setPriceMax("");
    setSelectedVehicleCatalogId("");
    persistSelectedVehicleCookie("");
    setAttributeFilterState({});
  }

  // Rendered twice below (desktop <aside>, mobile FilterDrawer) — kept as
  // one node so the two never drift out of sync.
  const filterFields = (
    <div className="flex flex-col gap-6">
      <ActiveFilterTags
        tags={activeTags}
        onClearAll={handleClearAllFilters}
        clearAllLabel={t("clearFiltersLabel")}
      />
      <ProductFilters
        search={search}
        subcategoryFilter={
          <SubcategoryFilter
            subcategories={subcategories}
            counts={subcategoryCounts}
            selectedIds={selectedSubcategoryIds}
            onToggle={(subcategoryId) =>
              setSelectedSubcategoryIds((current) =>
                current.includes(subcategoryId)
                  ? current.filter((id) => id !== subcategoryId)
                  : [...current, subcategoryId],
              )
            }
          />
        }
        onSearchChange={(value) => {
          setSearch(value);
        }}
        filters={filters}
        facetCounts={facetCounts}
        brandOptions={brandOptions}
        selectedBrandIds={selectedBrandIds}
        onToggleBrand={(brandId) => {
          setSelectedBrandIds((current) =>
            current.includes(brandId) ? current.filter((id) => id !== brandId) : [...current, brandId],
          );
        }}
        priceMin={priceMin}
        priceMax={priceMax}
        onPriceMinChange={(value) => {
          setPriceMin(value);
        }}
        onPriceMaxChange={(value) => {
          setPriceMax(value);
        }}
        attributeFilterState={attributeFilterState}
        onToggleOption={toggleOption}
        onToggleBoolean={toggleBoolean}
        onNumberRangeChange={handleNumberRangeChange}
        garageVehicles={garageVehicles}
        selectedVehicleCatalogId={selectedVehicleCatalogId}
        onVehicleChange={(value) => {
          setSelectedVehicleCatalogId(value);
          persistSelectedVehicleCookie(value);
        }}
      />
    </div>
  );

  return (
    <>
      <ShopHero category={category} breadcrumbChain={breadcrumbChain} />
      <div className="border-t border-border bg-muted/40">
        <div className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-[280px_1fr]">
            <aside className="hidden h-fit rounded-2xl border border-border bg-card p-5 shadow-sm md:block md:sticky md:top-24 md:max-h-[calc(100dvh-7rem)] md:overflow-y-auto md:overscroll-contain lg:top-40 lg:max-h-[calc(100dvh-11rem)]">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {t("filtersHeading")}
              </h2>
              {filterFields}
            </aside>

            <div className="flex flex-col gap-6">
              {filterBarVehicle && (
                <VehicleFilterBar
                  vehicle={filterBarVehicle}
                  active={selectedVehicleCatalogId !== ""}
                  fallback={vehicleFallback && selectedVehicleCatalogId === ""}
                  onChange={(on) =>
                    setSelectedVehicleCatalogId(on ? String(filterBarVehicle.vehicleCatalog.id) : "")
                  }
                />
              )}
              <ShopToolbar
                resultCountLabel={t("resultCount", { count: data.total })}
                sortLabel={t("sortLabel")}
                sortValue={sortBy}
                sortOptions={sortOptions}
                onSortChange={(value) => setSortBy(value as SortBy)}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                gridLabel={t("viewGrid")}
                listLabel={t("viewList")}
                filterButtonLabel={t("filtersHeading")}
                onFilterClick={() => setFilterDrawerOpen(true)}
              />

              <ShopItemGrid
                items={data.items}
                layout={viewMode}
                getKey={(product) => product.id}
                emptyMessage={t("emptyState")}
                renderItem={(product, layout) => (
                  <ProductCard
                    product={product}
                    layout={layout}
                    wishlistItemId={lookupProductStatus(wishlistStatus, product.id)}
                    compareItemId={lookupProductStatus(compareStatus, product.id)}
                  />
                )}
                loading={loading}
              />

              <Pagination
                currentPage={data.page}
                totalPages={totalPages}
                onPageChange={fetchPage}
                getPageHref={getPageHref}
                navLabel={tCommon("pagination.nav")}
                prevLabel={tCommon("pagination.prev")}
                nextLabel={tCommon("pagination.next")}
              />
            </div>
          </div>
        </div>
      </div>

      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        title={t("filtersHeading")}
      >
        {filterFields}
      </FilterDrawer>
    </>
  );
}
