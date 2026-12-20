"use client";

import { useTranslations } from "next-intl";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { formatGarageVehicleLabel } from "@/lib/format";
import { garageIcon } from "./GarageHeaderPanel";

// Above a product grid: whether the list is narrowed to the visitor's
// vehicle, with a one-click way out ("show all products") and back in.
// Narrowing is a convenience, never a wall — everything stays one click
// away. `fallback` = the page wanted to narrow, but nothing here fits this
// vehicle, so it shows everything and says so.
export function VehicleFilterBar({
  vehicle,
  active,
  onChange,
  fallback = false,
}: {
  vehicle: GarageVehicle;
  active: boolean;
  onChange: (active: boolean) => void;
  fallback?: boolean;
}) {
  const t = useTranslations("GarageHub");
  const label = formatGarageVehicleLabel(vehicle);

  return (
    <div
      className={`flex flex-col gap-2 rounded-2xl px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
        active ? "bg-[#14213d] text-white" : "border border-border bg-card"
      }`}
    >
      <p className="flex items-center gap-2.5">
        <span className={active ? "text-primary" : "text-primary-text"}>{garageIcon}</span>
        <span>
          {active
            ? t.rich("filterActive", { vehicle: label, b: (chunks) => <strong>{chunks}</strong> })
            : fallback
              ? t.rich("filterFallback", { vehicle: label, b: (chunks) => <strong>{chunks}</strong> })
              : t.rich("filterInactive", { vehicle: label, b: (chunks) => <strong>{chunks}</strong> })}
        </span>
      </p>
      {!fallback && (
        <button
          type="button"
          onClick={() => onChange(!active)}
          className={`shrink-0 rounded-full px-4 py-1.5 font-semibold transition-colors ${
            active
              ? "border border-white/40 hover:border-primary hover:text-primary"
              : "bg-primary text-primary-foreground hover:bg-primary-hover"
          }`}
        >
          {active ? `${t("showAllProducts")} ✕` : t("showMyVehicleOnly")}
        </button>
      )}
    </div>
  );
}
