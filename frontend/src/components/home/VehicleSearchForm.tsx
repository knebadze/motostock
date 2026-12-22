"use client";

import { useId, useMemo, useState } from "react";
import { buildVehicleCatalogSlug } from "@/lib/api/vehicle-catalog";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Select } from "@/components/shared/Select";
import type { GarageVehicle, VehicleSearchOption, VehicleTypeRef } from "@/lib/api/vehicle-catalog";
import { formatVehicleCatalogLabel } from "@/lib/format";
import { ManualVehicleSelect } from "./ManualVehicleSelect";
import { catalogEntryCoversYear } from "@/lib/vehicle-years";

// Orchestrates the two ways a visitor can identify their vehicle: pick it
// straight from their own garage (visitors with saved vehicles only), or
// fill it in by hand — vehicle type first, then brand/model/year
// (ManualVehicleSelect), each list narrowed by the choice before it. The two
// are mutually exclusive, picking one clears/disables the other. Either way
// it's a one-time search: it opens the compatible-products page and never
// changes the garage.
export function VehicleSearchForm({
  vehicleCatalog,
  vehicleTypes,
  garageVehicles,
}: {
  vehicleCatalog: VehicleSearchOption[];
  vehicleTypes: VehicleTypeRef[];
  garageVehicles: GarageVehicle[];
}) {
  const t = useTranslations("Home");
  const tGarage = useTranslations("Account.garage");
  const tSelect = useTranslations("Common.select");
  const locale = useLocale() as "ka" | "en" | "ru";
  const router = useRouter();
  const garageSelectId = useId();
  const typeSelectId = useId();

  const [garageVehicleId, setGarageVehicleId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [modelId, setModelId] = useState("");
  const [year, setYear] = useState("");

  const hasGarage = garageVehicles.length > 0;

  function handleGarageChange(value: string) {
    setGarageVehicleId(value);
    if (value) {
      setTypeId("");
      setBrandId("");
      setModelId("");
      setYear("");
    }
  }

  function handleTypeChange(value: string) {
    setGarageVehicleId("");
    setTypeId(value);
    setBrandId("");
    setModelId("");
    setYear("");
  }

  // Types that actually have catalog entries, most entries first
  // (motorcycles) — same order as the garage's VehiclePicker.
  const typeOptions = useMemo(() => {
    const counts = new Map<number, number>();
    for (const entry of vehicleCatalog) {
      if (entry.categoryId != null) counts.set(entry.categoryId, (counts.get(entry.categoryId) ?? 0) + 1);
    }
    return vehicleTypes
      .filter((type) => counts.has(type.id))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
      .map((type) => ({ value: String(type.id), label: type.name[locale] }));
  }, [vehicleCatalog, vehicleTypes, locale]);

  // Brand/model/year lists only offer what exists for the chosen type.
  const typedCatalog = useMemo(
    () => vehicleCatalog.filter((entry) => String(entry.categoryId) === typeId),
    [vehicleCatalog, typeId],
  );

  function handleBrandChange(value: string) {
    setGarageVehicleId("");
    setBrandId(value);
    setModelId("");
    setYear("");
  }

  function handleModelChange(value: string) {
    setGarageVehicleId("");
    setModelId(value);
    setYear("");
  }

  function handleYearChange(value: string) {
    setGarageVehicleId("");
    setYear(value);
  }

  const matchingEntries = useMemo(
    () =>
      typedCatalog.filter(
        (entry) => String(entry.brand.id) === brandId && String(entry.model.id) === modelId,
      ),
    [typedCatalog, brandId, modelId],
  );

  function handleSearch() {
    // ?year= so the results page's "save to my garage" knows the year.
    if (garageVehicleId) {
      const garageVehicle = garageVehicles.find((vehicle) => String(vehicle.vehicleCatalog.id) === garageVehicleId);
      router.push({
        pathname: `/compatible-products/${garageVehicle ? buildVehicleCatalogSlug(garageVehicle.vehicleCatalog) : garageVehicleId}`,
        query: garageVehicle ? { year: String(garageVehicle.year) } : {},
      });
      return;
    }

    const yearNum = Number(year);
    // If more than one catalog row covers this exact year (different
    // variants/trims of the same brand+model+year), just take the first —
    // good enough to land the visitor in the right compatible-products set,
    // which they can refine further with the destination page's own filters.
    const resolved = matchingEntries.find(
      (entry) =>
        catalogEntryCoversYear(entry, yearNum),
    );
    if (!resolved) return;
    router.push({ pathname: `/compatible-products/${buildVehicleCatalogSlug(resolved)}`, query: { year } });
  }

  const canSearch = Boolean(garageVehicleId) || Boolean(typeId && brandId && modelId && year);

  const garageOptions = [
    { value: "", label: t("searchGaragePlaceholder") },
    ...garageVehicles.map((vehicle) => ({
      value: String(vehicle.vehicleCatalog.id),
      label: formatVehicleCatalogLabel(vehicle.vehicleCatalog),
    })),
  ];

  return (
    <div className="flex w-full max-w-3xl flex-col gap-3 rounded-2xl bg-background/95 p-4 shadow-xl backdrop-blur sm:p-5">
      {hasGarage && (
        <>
          <div>
            <label
              htmlFor={garageSelectId}
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {t("searchGarageLabel")}
            </label>
            <Select
              id={garageSelectId}
              options={garageOptions}
              value={garageVehicleId}
              onChange={handleGarageChange}
              searchable
              placeholder={t("searchGaragePlaceholder")}
              searchPlaceholder={tSelect("search")}
              emptyLabel={tSelect("empty")}
            />
          </div>

          <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("searchOrDivider")}
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      {/* 1 column on phones, 2×2 + full-width button on sm, one row from md. */}
      <div className="grid gap-3 sm:grid-cols-2 sm:items-end md:flex">
        <div className="flex-1">
          <label
            htmlFor={typeSelectId}
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {tGarage("categoryLabel")}
          </label>
          <Select
            id={typeSelectId}
            options={typeOptions}
            value={typeId}
            onChange={handleTypeChange}
            disabled={Boolean(garageVehicleId)}
            placeholder={tGarage("categoryPlaceholder")}
          />
        </div>
        <ManualVehicleSelect
          vehicleCatalog={typedCatalog}
          brandId={brandId}
          modelId={modelId}
          year={year}
          onBrandChange={handleBrandChange}
          onModelChange={handleModelChange}
          onYearChange={handleYearChange}
          disabled={Boolean(garageVehicleId) || !typeId}
        />
        <button
          type="button"
          onClick={handleSearch}
          disabled={!canSearch}
          className="rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50 sm:col-span-2 md:shrink-0"
        >
          {t("searchButton")}
        </button>
      </div>
    </div>
  );
}
