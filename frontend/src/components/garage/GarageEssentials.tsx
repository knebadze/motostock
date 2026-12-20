import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/shop/ProductCard";
import { getCategoriesFromServer, getProductsPageFromServer } from "@/lib/api/server";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { formatGarageVehicleLabel } from "@/lib/format";
import { WorkshopRequestButton } from "./WorkshopRequestButton";

// Per "regular maintenance" category (Category.isGarageEssential, flagged by
// the admin), how many fitting parts the garage page shows.
const ITEMS_PER_CATEGORY = 4;

// The garage page's "regular maintenance" block for the active vehicle:
// each flagged category with its newest parts that fit (the category link
// opens the category, already narrowed to this vehicle), plus "book the
// workshop". Categories with nothing fitting are left out; with none at all
// only the workshop prompt remains.
export async function GarageEssentials({
  vehicle,
  locale,
  contact,
}: {
  vehicle: GarageVehicle;
  locale: "ka" | "en" | "ru";
  // Prefill for the workshop form (signed-in customer).
  contact?: { name: string; phone: string };
}) {
  const t = await getTranslations({ locale, namespace: "GarageHub" });
  const essentials = (await getCategoriesFromServer())
    .filter((category) => category.isGarageEssential)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const blocks = (
    await Promise.all(
      essentials.map(async (category) => ({
        category,
        products: (await getProductsPageFromServer(category.id, 1, "newest", vehicle.vehicleCatalog.id)).items.slice(
          0,
          ITEMS_PER_CATEGORY,
        ),
      })),
    )
  ).filter((block) => block.products.length > 0);
  const label = formatGarageVehicleLabel(vehicle);

  return (
    <section className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t("essentialsTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("essentialsSubtitle", { vehicle: label })}</p>
        </div>
        <WorkshopRequestButton vehicle={vehicle} defaultName={contact?.name} defaultPhone={contact?.phone} />
      </div>
      {blocks.length > 0 && (
        <div className="mt-6 flex flex-col gap-8">
          {blocks.map(({ category, products }) => (
            <div key={category.id}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 className="text-lg font-semibold">{category.name[locale]}</h3>
                <Link href={`/${category.slug}`} className="text-sm font-semibold text-primary-text hover:underline">
                  {t("viewAll")} →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} layout="grid" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
