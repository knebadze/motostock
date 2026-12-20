import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import {
  getCompatibleProductsPageFromServer,
  getMyProfileFromServer,
  getGarageContextFromServer,
  getLookupItemsFromServer,
  getMyGarageFromServer,
  getVinDecodeStatusFromServer,
} from "@/lib/api/server";
import { GarageSection } from "@/components/garage/GarageSection";
import type { ProductListItem } from "@/lib/api/products";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { GarageManager } from "@/components/account/GarageManager";
import { GarageEssentials } from "@/components/garage/GarageEssentials";
import { noindexMetadata } from "@/lib/seo";
import { getLocale } from "next-intl/server";

// How many fitting parts the "parts for …" strip shows.
const GARAGE_PARTS_LIMIT = 8;

export const metadata: Metadata = noindexMetadata({ follow: false });

export default async function GaragePage() {
  // The catalog/models the "add vehicle" form picks from aren't fetched
  // here — GarageManager loads them when the form is first opened.
  const [garage, fuelTypes, transmissionTypes, vinDecodeStatus, garageContext, profile, locale] =
    await Promise.all([
      getMyGarageFromServer(),
      getLookupItemsFromServer("fuel-types"),
      getLookupItemsFromServer("transmission-types"),
      getVinDecodeStatusFromServer(),
      getGarageContextFromServer(),
      getMyProfileFromServer(),
      getLocale(),
    ]);
  const active = garageContext.activeVehicle;
  const products = active
    ? (await getCompatibleProductsPageFromServer(active.vehicleCatalog.id, 1)).items.slice(0, GARAGE_PARTS_LIMIT)
    : [];

  return (
    <GaragePageView
      garage={garage}
      fuelTypes={fuelTypes}
      transmissionTypes={transmissionTypes}
      vinDecodeEnabled={vinDecodeStatus.enabled}
      activeVehicle={active}
      products={products}
      essentials={
        active ? (
          <GarageEssentials
            vehicle={active}
            locale={locale as "ka" | "en" | "ru"}
            contact={
              profile
                ? { name: [profile.firstName, profile.lastName].filter(Boolean).join(" "), phone: profile.phone ?? "" }
                : undefined
            }
          />
        ) : null
      }
    />
  );
}

function GaragePageView({
  garage,
  fuelTypes,
  transmissionTypes,
  vinDecodeEnabled,
  activeVehicle,
  products,
  essentials,
}: {
  // Server-rendered "regular maintenance" block (GarageEssentials).
  essentials: React.ReactNode;
  activeVehicle: GarageVehicle | null;
  products: ProductListItem[];
  garage: Awaited<ReturnType<typeof getMyGarageFromServer>>;
  fuelTypes: Awaited<ReturnType<typeof getLookupItemsFromServer>>;
  transmissionTypes: Awaited<ReturnType<typeof getLookupItemsFromServer>>;
  vinDecodeEnabled: boolean;
}) {
  const t = useTranslations("Account");

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{t("nav.garage")}</h1>
      <div className="mt-6">
        <GarageManager
          initialGarage={garage}
          fuelTypes={fuelTypes}
          transmissionTypes={transmissionTypes}
          vinDecodeEnabled={vinDecodeEnabled}
          initialActiveVehicleCatalogId={activeVehicle?.vehicleCatalog.id ?? null}
        />
      </div>
      {/* The section brings its own page padding — pull it back to the
          account column's edges. */}
      <div className="-mx-4 sm:-mx-6 lg:-mx-8">
        {essentials}
        <GarageSection
          variant="page"
          isGuest={false}
          vehicles={garage}
          activeVehicle={activeVehicle}
          products={products}
        />
      </div>
    </div>
  );
}
