"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { buildVehicleCatalogSlug } from "@/lib/api/vehicle-catalog";
import { VehiclePicker } from "./VehiclePicker";
import { searchIcon } from "./VehicleSearchBar";

export type VehiclePickMode = "search" | "add";

// One vehicle picker, two intents, chosen by tab:
//  - "search" (ერთჯერადი ძიება): opens that vehicle's compatible-products
//    page and never touches the garage, so it works the same for guests and
//    signed-in customers;
//  - "add": saves the vehicle to the garage (onAdd — the guest cookie garage
//    or the account's, via useGarageActions).
// Used wherever the garage offers adding a vehicle (homepage empty-garage
// banner, header garage panel, guest garage page).
export function VehicleSearchOrAdd({
  onAdd,
  busy,
  tone = "default",
  initialMode = "search",
  onSearch,
}: {
  onAdd: (vehicleCatalogId: number, year: number) => void | Promise<void>;
  busy?: boolean;
  tone?: "default" | "dark";
  initialMode?: VehiclePickMode;
  // E.g. close the header panel before navigating away.
  onSearch?: () => void;
}) {
  const t = useTranslations("GarageHub");
  const router = useRouter();
  const [mode, setMode] = useState<VehiclePickMode>(initialMode);

  const tabClass = (active: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
      active
        ? "bg-primary text-primary-foreground"
        : tone === "dark"
          ? "text-white/80 hover:text-white"
          : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        className={`flex w-fit flex-wrap gap-1 rounded-full p-1 ${tone === "dark" ? "bg-white/10" : "bg-muted"}`}
      >
        <button type="button" aria-pressed={mode === "search"} onClick={() => setMode("search")} className={tabClass(mode === "search")}>
          {t("oneTimeSearch")}
        </button>
        <button type="button" aria-pressed={mode === "add"} onClick={() => setMode("add")} className={tabClass(mode === "add")}>
          + {t("addVehicle")}
        </button>
      </div>
      <p className={`text-xs ${tone === "dark" ? "text-white/70" : "text-muted-foreground"}`}>
        {mode === "search" ? t("searchNotice") : t("addNotice")}
      </p>
      {/* key: a fresh picker per mode, so a half-filled form doesn't carry over. */}
      {mode === "search" ? (
        <VehiclePicker
          key="search"
          tone={tone}
          submitLabel={t("searchButton")}
          submitIcon={searchIcon}
          onPick={(entry, year) => {
            onSearch?.();
            router.push({
              pathname: `/compatible-products/${buildVehicleCatalogSlug(entry)}`,
              query: { year: String(year) },
            });
          }}
        />
      ) : (
        <VehiclePicker
          key="add"
          tone={tone}
          submitLabel={t("add")}
          busy={busy}
          onPick={(entry, year) => onAdd(entry.id, year)}
        />
      )}
    </div>
  );
}
