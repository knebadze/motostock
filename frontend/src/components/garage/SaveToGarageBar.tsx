"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Select } from "@/components/shared/Select";
import type { VehicleCatalogEntry } from "@/lib/api/vehicle-catalog";
import { useGarageActions } from "./useGarageActions";
import { catalogYearOptions } from "@/lib/vehicle-years";

// Under the one-time search results: "this search doesn't change your
// garage" + "save to my garage" (guest → cookie, customer → account). The
// year comes from the search (?year=); a catalog entry spanning several
// years without one asks for it first.
export function SaveToGarageBar({
  vehicle,
  initialYear,
  isGuest,
  alreadyInGarage,
}: {
  vehicle: VehicleCatalogEntry;
  initialYear: number | null;
  isGuest: boolean;
  alreadyInGarage: boolean;
}) {
  const t = useTranslations("GarageHub");
  const actions = useGarageActions(isGuest);
  const years = catalogYearOptions([vehicle]);
  const fixedYear = initialYear ?? (years.length === 1 ? years[0] : null);
  const [year, setYear] = useState(fixedYear ? String(fixedYear) : "");
  const [saved, setSaved] = useState(alreadyInGarage);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-sky-500/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-center gap-2 text-sm font-medium">
        <span className="flex size-6 items-center justify-center rounded-full border border-current text-xs" aria-hidden>
          i
        </span>
        {t("searchNotice")}
      </p>
      {saved ? (
        <span className="text-sm font-bold text-success">✓ {t("inGarage")}</span>
      ) : (
        <div className="flex items-center gap-2">
          {!fixedYear && years.length > 1 && (
            <div className="w-28">
              <Select
                ariaLabel={t("chooseYear")}
                options={years.map((value) => ({ value: String(value), label: String(value) }))}
                value={year}
                onChange={setYear}
                searchable
                placeholder={t("chooseYear")}
              />
            </div>
          )}
          <button
            type="button"
            disabled={!year || busy}
            onClick={async () => {
              setBusy(true);
              const ok = await actions.add(vehicle.id, Number(year));
              setBusy(false);
              if (ok) setSaved(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-foreground/30 bg-background px-4 py-2 text-sm font-bold transition-colors hover:border-primary hover:text-primary-text disabled:opacity-50"
          >
            + {t("saveToGarage")}
          </button>
        </div>
      )}
    </div>
  );
}
