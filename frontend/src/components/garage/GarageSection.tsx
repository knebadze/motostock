"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Select } from "@/components/shared/Select";
import { ProductsCarouselSection } from "@/components/home/ProductsCarouselSection";
import { buildVehicleCatalogSlug, type GarageVehicle } from "@/lib/api/vehicle-catalog";
import type { ProductListItem } from "@/lib/api/products";
import { formatGarageVehicleLabel } from "@/lib/format";
import { garageIcon } from "./GarageHeaderPanel";
import { VehiclePicker } from "./VehiclePicker";
import { useGarageActions } from "./useGarageActions";

// "ჩემი გარაჟი" strip: a navy bar (the active vehicle — switchable when
// there are several — "+ add" and "view all") over the parts that fit it.
// An empty garage gets an "add your vehicle" banner with the picker right
// in it, so a guest can start without leaving the page. Homepage section
// (POPULAR_FOR_VEHICLE) and the garage pages' "parts for …" block.
export function GarageSection({
  isGuest,
  vehicles,
  activeVehicle,
  products,
  variant = "home",
}: {
  isGuest: boolean;
  vehicles: GarageVehicle[];
  activeVehicle: GarageVehicle | null;
  products: ProductListItem[];
  // "page": on a garage page — no switcher/add (the cards above do that),
  // the bar just names the vehicle.
  variant?: "home" | "page";
}) {
  const t = useTranslations("GarageHub");
  const actions = useGarageActions(isGuest);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const picker = (
    <VehiclePicker
      tone="dark"
      submitLabel={t("add")}
      busy={busy}
      onPick={async (entry, year) => {
        setBusy(true);
        const ok = await actions.add(entry.id, year);
        setBusy(false);
        if (ok) setAdding(false);
      }}
    />
  );

  if (!activeVehicle) {
    if (variant === "page") return null;
    return (
      <section className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5 rounded-2xl bg-[#14213d] p-6 text-white sm:p-8">
          <div className="flex items-start gap-4">
            <span className="text-primary [&>svg]:size-10">{garageIcon}</span>
            <div>
              <h2 className="text-2xl font-bold tracking-tight">{t("emptyBannerTitle")}</h2>
              <p className="mt-1 text-sm text-white/80">{t("emptyBannerText")}</p>
            </div>
          </div>
          {picker}
        </div>
      </section>
    );
  }

  const compatibleHref = `/compatible-products/${buildVehicleCatalogSlug(activeVehicle.vehicleCatalog)}`;
  const header = (
    <div className="flex flex-col gap-4 rounded-2xl bg-[#14213d] px-5 py-4 text-white">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <span className="flex items-center gap-2.5 text-xl font-bold">
          <span className="text-primary [&>svg]:size-8">{garageIcon}</span>
          {variant === "page" ? t("partsFor", { vehicle: formatGarageVehicleLabel(activeVehicle) }) : t("title")}
        </span>
        {variant === "home" &&
          (vehicles.length > 1 ? (
            <div className="min-w-56 [&_button]:border-white/40 [&_button]:bg-transparent [&_button]:text-white">
              <Select
                ariaLabel={t("select")}
                options={vehicles.map((vehicle) => ({
                  value: String(vehicle.vehicleCatalog.id),
                  label: formatGarageVehicleLabel(vehicle),
                }))}
                value={String(activeVehicle.vehicleCatalog.id)}
                onChange={(value) => {
                  const vehicle = vehicles.find((item) => String(item.vehicleCatalog.id) === value);
                  if (vehicle) actions.select(vehicle);
                }}
              />
            </div>
          ) : (
            <span className="rounded-lg border border-white/40 px-3 py-1.5 text-sm font-semibold">
              {formatGarageVehicleLabel(activeVehicle)}
            </span>
          ))}
        <div className="ml-auto flex flex-wrap items-center gap-4 text-sm font-semibold">
          {variant === "home" && (
            <button type="button" onClick={() => setAdding((current) => !current)} className="hover:text-primary">
              + {t("addVehicle")}
            </button>
          )}
          <Link href={compatibleHref} className="hover:text-primary">
            {t("viewAll")} →
          </Link>
        </div>
      </div>
      {adding && picker}
      {isGuest && variant === "home" && <p className="text-xs text-white/70">{t("guestNotice")}</p>}
    </div>
  );

  return (
    <ProductsCarouselSection
      title={t("title")}
      products={products}
      header={header}
      emptyState={<p className="text-sm text-muted-foreground">{t("noParts")}</p>}
    />
  );
}
