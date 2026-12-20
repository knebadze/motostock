"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { replaceUrlQueryParams } from "@/lib/url-query-state";
import type { SelectOption } from "@/components/shared/Select";
import { Pagination, usePageHref, useServerPagination, type PagedResult } from "@/components/shared/Pagination";
import { FilterDrawer } from "@/components/shared/FilterDrawer";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import type { Category } from "@/lib/api/categories";
import type { BrandModelRef } from "@/lib/api/vehicle-catalog";
import {
  getVehicleFacetCounts,
  listVehicleListingsPage,
  type VehicleFacetCounts,
  type VehicleListing,
  type VehicleSpecFilters,
} from "@/lib/api/vehicle-listings";
import type { VehicleCategoryFilter, VehicleSpecField } from "@/lib/api/vehicle-category-filters";
import { getWishlistStatus } from "@/lib/api/wishlist";
import { getCompareStatus } from "@/lib/api/compare";
import { shouldCheckWishlistStatus, shouldCheckCompareStatus } from "@/lib/api/collection-status-gate";
import { useCollectionStatusMap, lookupVehicleListingStatus } from "@/components/shared/useCollectionStatusMap";
import { ActiveFilterTags, type ActiveFilterTag } from "./ActiveFilterTags";
import { VehicleFilters, type SpecFilterState } from "./VehicleFilters";
import type { BrandOption } from "./ProductFilters";
import { VehicleListingCard } from "./VehicleListingCard";
import { ShopHero } from "./ShopHero";
import { SubcategoryFilter } from "./SubcategoryFilter";
import { ShopToolbar } from "./ShopToolbar";
import { ShopItemGrid } from "./ShopItemGrid";
import type { ViewMode } from "./ViewModeToggle";

type SortBy = "newest" | "price-asc" | "price-desc" | "year-desc";
const SORT_VALUES: SortBy[] = ["newest", "price-asc", "price-desc", "year-desc"];
const FILTER_DEBOUNCE_MS = 350;

function parseSortBy(value: string): SortBy {
  return (SORT_VALUES as string[]).includes(value) ? (value as SortBy) : "newest";
}

const EMPTY_SPEC_STATE: SpecFilterState = {
  optionIds: [],
  booleanEnabled: false,
  numberMin: "",
  numberMax: "",
};

export function VehicleShopPage({
  category,
  breadcrumbChain,
  subcategories,
  subcategoryCategoryIds,
  subcategoryCounts,
  brands,
  initialData,
  filters,
  initialSort = "newest",
  initialEventId,
}: {
  category: Category;
  breadcrumbChain: Category[];
  // Direct subcategories, shown as filter checkboxes (SubcategoryFilter).
  subcategories: Category[];
  // Each subcategory's id -> itself + all its descendants: picking one
  // filters by that whole subtree (categoryIds is an exact-match set).
  subcategoryCategoryIds: Record<number, number[]>;
  // Items under each subcategory — shown in the subcategory filter.
  subcategoryCounts?: Record<number, number>;
  // The distinct brands present among matching listings — feeds the
  // brand-checkbox facet list. Computed server-side by a lean, dedicated
  // query (getVehicleBrandFacetsFromServer) instead of shipping every
  // matching listing's full card data just to re-derive this list here.
  brands: BrandModelRef[];
  // Real server pagination — feeds the actual grid.
  initialData: PagedResult<VehicleListing>;
  filters: VehicleCategoryFilter[];
  initialSort?: string;
  // Set by the homepage hero-slider's event-scoped DISCOUNT slides — fixed
  // for this page's lifetime (not a togglable UI control, same treatment as
  // ShopAllProductsPage.tsx's identical prop), and kept in the URL across
  // page/sort changes below so pagination/sorting doesn't silently drop back
  // to "every vehicle in this category."
  initialEventId?: number;
}) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const t = useTranslations("Shop");
  const tCommon = useTranslations("Common");
  const tErrors = useTranslations("ApiErrors");

  const [search, setSearch] = useState("");
  const [selectedSubcategoryIds, setSelectedSubcategoryIds] = useState<number[]>([]);
  const [selectedBrandIds, setSelectedBrandIds] = useState<number[]>([]);
  const [yearMin, setYearMin] = useState("");
  const [yearMax, setYearMax] = useState("");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [specFilterState, setSpecFilterState] = useState<
    Partial<Record<VehicleSpecField, SpecFilterState>>
  >({});
  const [sortBy, setSortBy] = useState<SortBy>(() => parseSortBy(initialSort));
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const { data, totalPages, loading, load } = useServerPagination(initialData);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  // One batched wishlist/compare status check for the current page's grid
  // instead of each VehicleListingCard's own WishlistButton/CompareButton
  // checking individually — re-runs whenever the visible page/filter set
  // changes (see useCollectionStatusMap's own comment).
  const visibleListingIds = useMemo(() => data.items.map((listing) => listing.id), [data.items]);
  const wishlistStatus = useCollectionStatusMap(
    getWishlistStatus,
    [],
    visibleListingIds,
    shouldCheckWishlistStatus,
  );
  const compareStatus = useCollectionStatusMap(getCompareStatus, [], visibleListingIds, shouldCheckCompareStatus);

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

  function updateSpecState(field: VehicleSpecField, patch: Partial<SpecFilterState>) {
    setSpecFilterState((current) => ({
      ...current,
      [field]: { ...(current[field] ?? EMPTY_SPEC_STATE), ...patch },
    }));
  }

  function toggleSpecOption(field: VehicleSpecField, optionId: number) {
    const existing = specFilterState[field] ?? EMPTY_SPEC_STATE;
    const optionIds = existing.optionIds.includes(optionId)
      ? existing.optionIds.filter((id) => id !== optionId)
      : [...existing.optionIds, optionId];
    updateSpecState(field, { optionIds });
  }

  function toggleSpecBoolean(field: VehicleSpecField) {
    const existing = specFilterState[field] ?? EMPTY_SPEC_STATE;
    updateSpecState(field, { booleanEnabled: !existing.booleanEnabled });
  }

  function handleSpecNumberRangeChange(field: VehicleSpecField, part: "min" | "max", value: string) {
    updateSpecState(field, part === "min" ? { numberMin: value } : { numberMax: value });
  }

  const specFilters: VehicleSpecFilters = useMemo(() => {
    const lookupFilters: { field: VehicleSpecField; ids: number[] }[] = [];
    const numberRanges: { field: VehicleSpecField; min?: number; max?: number }[] = [];
    const booleanFields: VehicleSpecField[] = [];

    for (const [fieldText, state] of Object.entries(specFilterState)) {
      const field = fieldText as VehicleSpecField;
      if (state.optionIds.length > 0) lookupFilters.push({ field, ids: state.optionIds });
      if (state.booleanEnabled) booleanFields.push(field);
      const min = state.numberMin.trim() ? Number(state.numberMin) : undefined;
      const max = state.numberMax.trim() ? Number(state.numberMax) : undefined;
      if (min != null || max != null) numberRanges.push({ field, min, max });
    }

    return { lookupFilters, numberRanges, booleanFields };
  }, [specFilterState]);

  // The current filters, as both the listing grid and the live sidebar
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
      search: search.trim() || undefined,
      brandIds: selectedBrandIds.length > 0 ? selectedBrandIds : undefined,
      yearMin: yearMin.trim() ? Number(yearMin) : undefined,
      yearMax: yearMax.trim() ? Number(yearMax) : undefined,
      priceMin: priceMin.trim() ? Number(priceMin) : undefined,
      priceMax: priceMax.trim() ? Number(priceMax) : undefined,
      bulkDiscountEventId: initialEventId,
      specFilters,
    };
  }

  function fetchPage(page: number) {
    return load(
      () => listVehicleListingsPage({ ...currentFilterParams(), page, pageSize: data.pageSize, sortBy }),
      (error) => toast.error(resolveApiErrorMessage(error, tErrors, t("loadVehiclesError"))),
    );
  }

  // Live sidebar counts under the current filters — same as
  // ProductShopPage: on mount (brands have none until then) and after each
  // filter change, debounced; only the latest response is applied.
  const [facetCounts, setFacetCounts] = useState<VehicleFacetCounts | null>(null);
  const facetRequestRef = useRef(0);
  useEffect(() => {
    const request = ++facetRequestRef.current;
    const timeoutId = setTimeout(() => {
      getVehicleFacetCounts(currentFilterParams())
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
    yearMin,
    yearMax,
    priceMin,
    priceMax,
    specFilters,
  ]);

  // Search/brand/year/price/spec/sort filters all move server-side together
  // (page/sort/pagination too — see listVehicleListingsPage) — any change
  // here refetches (debounced) page 1 instead of re-filtering/re-sorting an
  // already-fetched array in the browser.
  //
  // Skips its very first run — see ProductShopPage.tsx's identical guard
  // for why: without it, a deep link like ?page=3 got silently overwritten
  // by an unwanted fetchPage(1) moments after mount.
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
    yearMin,
    yearMax,
    priceMin,
    priceMax,
    specFilters,
    sortBy,
  ]);

  // Keep page/sort in the URL — they change WHICH content is visible, so each
  // combination must be its own crawlable, shareable, bookmarkable address.
  // Search/brand/year/price/spec filters stay client-only state (deliberately
  // not synced — faceted-filter combinations aren't meant to be individually
  // indexed).
  useEffect(() => {
    // history.replaceState, not router.replace — see url-query-state.ts.
    replaceUrlQueryParams({
      page: data.page > 1 ? String(data.page) : null,
      sort: sortBy !== "newest" ? sortBy : null,
      eventId: initialEventId != null ? String(initialEventId) : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.page, sortBy]);

  // Crawlable page links — same URL state the effect above mirrors.
  const getPageHref = usePageHref({
    sort: sortBy !== "newest" ? sortBy : null,
    eventId: initialEventId != null ? String(initialEventId) : null,
  });

  const sortOptions: SelectOption[] = [
    { value: "newest", label: t("sortNewest") },
    { value: "price-asc", label: t("sortPriceAsc") },
    { value: "price-desc", label: t("sortPriceDesc") },
    { value: "year-desc", label: t("sortYearDesc") },
  ];

  const specFiltersByField = useMemo(() => {
    const map = new Map<VehicleSpecField, VehicleCategoryFilter>();
    for (const filter of filters) {
      if (filter.specField) map.set(filter.specField, filter);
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

    if (yearMin.trim() || yearMax.trim()) {
      tags.push({
        key: "year",
        label: `${t("yearFilterLabel")}: ${yearMin || "?"}–${yearMax || "?"}`,
        onRemove: () => {
          setYearMin("");
          setYearMax("");
        },
      });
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

    for (const [fieldText, state] of Object.entries(specFilterState)) {
      const field = fieldText as VehicleSpecField;
      const filter = specFiltersByField.get(field);
      if (!filter) continue;

      for (const optionId of state.optionIds) {
        const option = filter.lookupOptions?.find((item) => item.id === optionId);
        if (!option) continue;
        tags.push({
          key: `spec-${field}-opt-${optionId}`,
          label: option.label[locale],
          onRemove: () => toggleSpecOption(field, optionId),
        });
      }

      if (state.booleanEnabled) {
        tags.push({
          key: `spec-${field}-bool`,
          label: filter.specFieldLabel?.[locale] ?? field,
          onRemove: () => toggleSpecBoolean(field),
        });
      }

      if (state.numberMin.trim() || state.numberMax.trim()) {
        tags.push({
          key: `spec-${field}-range`,
          label: `${filter.specFieldLabel?.[locale] ?? field}: ${state.numberMin || "?"}–${state.numberMax || "?"}`,
          onRemove: () => {
            updateSpecState(field, { numberMin: "", numberMax: "" });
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
    yearMin,
    yearMax,
    priceMin,
    priceMax,
    specFilterState,
    specFiltersByField,
    locale,
  ]);

  function handleClearAllFilters() {
    setSearch("");
    setSelectedSubcategoryIds([]);
    setSelectedBrandIds([]);
    setYearMin("");
    setYearMax("");
    setPriceMin("");
    setPriceMax("");
    setSpecFilterState({});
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
      <VehicleFilters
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
        yearMin={yearMin}
        yearMax={yearMax}
        onYearMinChange={(value) => {
          setYearMin(value);
        }}
        onYearMaxChange={(value) => {
          setYearMax(value);
        }}
        priceMin={priceMin}
        priceMax={priceMax}
        onPriceMinChange={(value) => {
          setPriceMin(value);
        }}
        onPriceMaxChange={(value) => {
          setPriceMax(value);
        }}
        specFilterState={specFilterState}
        onToggleSpecOption={toggleSpecOption}
        onToggleSpecBoolean={toggleSpecBoolean}
        onSpecNumberRangeChange={handleSpecNumberRangeChange}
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
                getKey={(listing) => listing.id}
                emptyMessage={t("emptyState")}
                renderItem={(listing, layout) => (
                  <VehicleListingCard
                    listing={listing}
                    layout={layout}
                    wishlistItemId={lookupVehicleListingStatus(wishlistStatus, listing.id)}
                    compareItemId={lookupVehicleListingStatus(compareStatus, listing.id)}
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
