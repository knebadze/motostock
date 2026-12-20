import type { Metadata } from "next";
import { redirect } from "@/i18n/navigation";
import {
  getCompatibleProductsPageFromServer,
  getCurrentUserFromServer,
  getGarageContextFromServer,
} from "@/lib/api/server";
import { GuestGaragePage } from "@/components/garage/GuestGaragePage";
import { GarageSection } from "@/components/garage/GarageSection";
import { GarageEssentials } from "@/components/garage/GarageEssentials";
import { noindexMetadata } from "@/lib/seo";

export const metadata: Metadata = noindexMetadata({ follow: false });

// GARAGE_PARTS_LIMIT: how many fitting parts the "parts for …" strip shows.
const GARAGE_PARTS_LIMIT = 8;

// A guest's (cookie) garage. Signed in → the account garage.
export default async function GuestGarageRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [user, garage] = await Promise.all([getCurrentUserFromServer(), getGarageContextFromServer()]);
  if (user) redirect({ href: "/account/garage", locale });

  const active = garage.activeVehicle;
  const products = active
    ? (await getCompatibleProductsPageFromServer(active.vehicleCatalog.id, 1)).items.slice(0, GARAGE_PARTS_LIMIT)
    : [];

  return (
    <>
      <div className="mx-auto max-w-site px-4 pt-8 sm:px-6 lg:px-8">
        <GuestGaragePage
          vehicles={garage.vehicles}
          activeVehicleCatalogId={active?.vehicleCatalog.id ?? null}
        />
      </div>
      {active && <GarageEssentials vehicle={active} locale={locale as "ka" | "en" | "ru"} />}
      <GarageSection
        variant="page"
        isGuest
        vehicles={garage.vehicles}
        activeVehicle={active}
        products={products}
      />
    </>
  );
}
