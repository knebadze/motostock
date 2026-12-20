"use client";

import { useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Select } from "@/components/shared/Select";
import { ManualVehicleSelect } from "@/components/home/ManualVehicleSelect";
import type { VehicleCatalogOption } from "@/lib/api/vehicle-catalog";
import { useVehicleSearchOptions } from "./useVehicleSearchOptions";
import { catalogEntryCoversYear } from "@/lib/vehicle-years";

// Vehicle type (motorcycle / moped / ATV / scooter — the catalog entry's
// category) → brand → model → year, resolved to the catalog entry covering that year
// (the first, when several variants do — same rule as the hero search).
// Used to add a garage vehicle and for the one-time search.
export function VehiclePicker({
  onPick,
  submitLabel,
  submitIcon,
  busy,
  tone = "default",
  initial,
}: {
  onPick: (entry: VehicleCatalogOption, year: number) => void | Promise<void>;
  submitLabel: string;
  submitIcon?: React.ReactNode;
  busy?: boolean;
  // "dark": white fields on the navy search bar (one-time search).
  tone?: "default" | "dark";
  initial?: { categoryId?: string; brandId: string; modelId: string; year: string };
}) {
  const t = useTranslations("GarageHub");
  const tGarage = useTranslations("Account.garage");
  const locale = useLocale() as "ka" | "en" | "ru";
  const typeSelectId = useId();
  const { options, failed } = useVehicleSearchOptions(true);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [brandId, setBrandId] = useState(initial?.brandId ?? "");
  const [modelId, setModelId] = useState(initial?.modelId ?? "");
  const [year, setYear] = useState(initial?.year ?? "");

  // Types actually present in the catalog, most entries first (motorcycles).
  const typeOptions = useMemo(() => {
    const counts = new Map<number, { category: VehicleCatalogOption["category"]; count: number }>();
    for (const entry of options ?? []) {
      const current = counts.get(entry.category.id);
      counts.set(entry.category.id, { category: entry.category, count: (current?.count ?? 0) + 1 });
    }
    return [...counts.values()]
      .sort((a, b) => b.count - a.count)
      .map(({ category }) => ({ value: String(category.id), label: category.name[locale] }));
  }, [options, locale]);

  // An initial brand/model without a type (search page prefill): take the
  // type from the catalog.
  const effectiveCategoryId =
    categoryId ||
    (initial?.modelId
      ? String(options?.find((entry) => String(entry.model.id) === initial.modelId)?.category.id ?? "")
      : "");
  const typedOptions = useMemo(
    () => (options ?? []).filter((entry) => String(entry.category.id) === effectiveCategoryId),
    [options, effectiveCategoryId],
  );

  const resolved = useMemo(() => {
    const yearNum = Number(year);
    if (!options || !brandId || !modelId || !yearNum) return null;
    return (
      typedOptions.find(
        (entry) =>
          String(entry.brand.id) === brandId &&
          String(entry.model.id) === modelId &&
          catalogEntryCoversYear(entry, yearNum),
      ) ?? null
    );
  }, [options, typedOptions, brandId, modelId, year]);

  if (failed) return <p className="text-sm text-destructive">{t("loadError")}</p>;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (resolved) void onPick(resolved, Number(year));
      }}
      className={`flex flex-col gap-3 md:flex-row md:items-end ${
        tone === "dark" ? "[&_label]:text-white/80" : ""
      }`}
    >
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
          value={effectiveCategoryId}
          onChange={(value) => {
            setCategoryId(value);
            setBrandId("");
            setModelId("");
            setYear("");
          }}
          disabled={!options}
          placeholder={tGarage("categoryPlaceholder")}
        />
      </div>
      <ManualVehicleSelect
        vehicleCatalog={typedOptions}
        brandId={brandId}
        modelId={modelId}
        year={year}
        onBrandChange={(value) => {
          setBrandId(value);
          setModelId("");
          setYear("");
        }}
        onModelChange={(value) => {
          setModelId(value);
          setYear("");
        }}
        onYearChange={setYear}
        disabled={!options || !effectiveCategoryId}
      />
      <button
        type="submit"
        disabled={!resolved || busy}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
      >
        {submitIcon}
        {submitLabel}
      </button>
    </form>
  );
}
