"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { buildVehicleCatalogSlug } from "@/lib/api/vehicle-catalog";
import { VehiclePicker } from "./VehiclePicker";

export const searchIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-5"
    aria-hidden
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

// The one-time search's navy bar: type → brand → model → year → "search", landing
// on that vehicle's compatible-products page (with ?year= so "save to my
// garage" there knows which year). Never touches the garage.
export function VehicleSearchBar({
  initial,
}: {
  initial?: { categoryId?: string; brandId: string; modelId: string; year: string };
}) {
  const t = useTranslations("GarageHub");
  const router = useRouter();
  return (
    <div className="rounded-2xl bg-[#14213d] p-5 sm:p-6">
      <VehiclePicker
        tone="dark"
        initial={initial}
        submitLabel={t("searchButton")}
        submitIcon={searchIcon}
        onPick={(entry, year) =>
          router.push({ pathname: `/compatible-products/${buildVehicleCatalogSlug(entry)}`, query: { year: String(year) } })
        }
      />
    </div>
  );
}
