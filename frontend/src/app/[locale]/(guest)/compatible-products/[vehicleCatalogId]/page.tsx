import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  getCompatibleProductsPageFromServer,
  getShopCategoryFacetsFromServer,
  getVehicleCatalogEntryFromServer,
  getGarageContextFromServer,
} from "@/lib/api/server";
import { VehicleSearchBar } from "@/components/garage/VehicleSearchBar";
import { SaveToGarageBar } from "@/components/garage/SaveToGarageBar";
import { catalogEntryCoversYear } from "@/lib/vehicle-years";
import { buildVehicleCatalogSlug, parseVehicleCatalogIdFromSlug } from "@/lib/api/vehicle-catalog";
import { permanentRedirect } from "@/i18n/navigation";
import { buildCanonicalUrl, getAlternateLanguages, noindexMetadata, parsePageParam } from "@/lib/seo";
import { formatVehicleCatalogLabel } from "@/lib/format";
import { siteConfig } from "@/config/site";
import { CompatibleProductsPage } from "@/components/shop/CompatibleProductsPage";
import { buildSocialMetadata } from "@/lib/share-metadata";

// The segment is the slug "honda-cbr600rr-2007-2012-123" (see
// buildVehicleCatalogSlug) — the folder keeps its old [vehicleCatalogId]
// name; only the trailing id is read from it.
type PageParams = { locale: "ka" | "en" | "ru"; vehicleCatalogId: string };
type PageSearchParams = { page?: string; year?: string };

// Was a blanket noindex — but "parts for <brand> <model>" is exactly the
// search this shop most wants to rank for, and this page is the answer.
// Indexable now with its own title/description/canonical/hreflang. A
// vehicle with zero compatible products stays noindex: an empty page is
// thin content that would only dilute the site in Google's eyes. Both
// fetches are cache()'d, so the page body below reuses them.
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<PageParams>;
  searchParams: Promise<PageSearchParams>;
}): Promise<Metadata> {
  const [{ locale, vehicleCatalogId }, { page }] = await Promise.all([params, searchParams]);
  const pageNum = parsePageParam(page);
  const id = parseVehicleCatalogIdFromSlug(vehicleCatalogId);
  if (id == null) return {};

  // Same cached requests as the page body below.
  const [vehicle, firstPage] = await Promise.all([
    getVehicleCatalogEntryFromServer(id),
    getCompatibleProductsPageFromServer(id, pageNum),
  ]);
  if (!vehicle) return {};

  const t = await getTranslations({ locale, namespace: "Metadata" });
  const vehicleLabel = formatVehicleCatalogLabel(vehicle);
  const title = t("compatibleProductsTitle", { vehicle: vehicleLabel, siteName: siteConfig.name });
  const description = t("compatibleProductsDescription", {
    vehicle: vehicleLabel,
    siteName: siteConfig.name,
    count: firstPage.total,
  });
  const pathname = `/compatible-products/${buildVehicleCatalogSlug(vehicle)}`;

  return {
    title: { absolute: title },
    description,
    // No compatible products yet → thin page, kept out of the index (and
    // then without a canonical — see noindexMetadata).
    ...(firstPage.total === 0
      ? noindexMetadata({ follow: true })
      : {
          // Page 2+ self-canonicalize (each lists different products).
          alternates: {
            canonical: buildCanonicalUrl(pathname, locale, { page: pageNum }),
            languages: getAlternateLanguages(pathname, { page: pageNum }),
          },
        }),
    ...(await buildSocialMetadata({ locale, title, description, pathname, imageSrc: vehicle.imageUrl })),
  };
}

export default async function VehicleCompatibleProductsPage({
  params,
  searchParams,
}: {
  params: Promise<PageParams>;
  searchParams: Promise<PageSearchParams>;
}) {
  const [{ locale, vehicleCatalogId }, { page, year }] = await Promise.all([params, searchParams]);
  const pageNum = parsePageParam(page);
  const id = parseVehicleCatalogIdFromSlug(vehicleCatalogId);
  if (id == null) {
    notFound();
  }
  const searchedYear = Number(year);

  // One page of compatible products (not the whole compatible set — a
  // vehicle covered by broad CATEGORY/ALL fitment rules can match most of
  // the catalog) plus the category facets, fetched alongside the vehicle.
  const [vehicle, firstPage, categories, garage] = await Promise.all([
    getVehicleCatalogEntryFromServer(id),
    getCompatibleProductsPageFromServer(id, pageNum),
    getShopCategoryFacetsFromServer({ vehicleCatalogId: id }),
    getGarageContextFromServer(),
  ]);
  if (!vehicle) {
    notFound();
  }
  // A page past the end (?page=99) — 404, not an empty duplicate.
  if (pageNum > 1 && firstPage.items.length === 0) {
    notFound();
  }

  // One URL per vehicle: the old bare-id links (/compatible-products/123)
  // and any outdated slug (brand/model renamed) get a 301 to the current
  // slugged form, so search engines consolidate on it.
  const canonicalSlug = buildVehicleCatalogSlug(vehicle);
  if (vehicleCatalogId !== canonicalSlug) {
    permanentRedirect({
      href: {
        pathname: `/compatible-products/${canonicalSlug}`,
        query: {
          ...(pageNum > 1 ? { page: String(pageNum) } : {}),
          ...(year ? { year } : {}),
        },
      },
      locale,
    });
  }

  // A year the search came with (?year=), if it's one this entry covers.
  const validYear =
    Number.isInteger(searchedYear) && catalogEntryCoversYear(vehicle, searchedYear) ? searchedYear : null;
  const inGarage = garage.vehicles.some(
    (item) => item.vehicleCatalog.id === vehicle.id && (validYear == null || item.year === validYear),
  );

  return (
    <CompatibleProductsPage
      vehicle={vehicle}
      initialData={firstPage}
      categories={categories}
      topSlot={
        <>
          <VehicleSearchBar
            initial={{
              categoryId: String(vehicle.category.id),
              brandId: String(vehicle.brand.id),
              modelId: String(vehicle.model.id),
              year: validYear ? String(validYear) : "",
            }}
          />
          <SaveToGarageBar
            vehicle={vehicle}
            initialYear={validYear}
            isGuest={garage.isGuest}
            alreadyInGarage={inGarage}
          />
        </>
      }
    />
  );
}
