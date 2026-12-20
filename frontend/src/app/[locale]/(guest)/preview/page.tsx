import type { Metadata } from "next";
import { getCategoriesFromServer, getVehicleSearchOptionsFromServer } from "@/lib/api/server";
import { noindexMetadata } from "@/lib/seo";
import { PromoPreview } from "@/components/home/PromoPreview";

export const metadata: Metadata = noindexMetadata({ follow: false });

// Admin "see it before publishing" page (lib/promo-preview.ts): renders the
// unsaved slide / special offer from this browser's localStorage with the
// real storefront components. Holds no data of its own — anyone else
// opening it just sees the empty state.
export default async function PromoPreviewPage() {
  const [categories, vehicleCatalog] = await Promise.all([
    getCategoriesFromServer(),
    getVehicleSearchOptionsFromServer(),
  ]);
  return <PromoPreview categories={categories} vehicleCatalog={vehicleCatalog} />;
}
