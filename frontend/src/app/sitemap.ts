import type { MetadataRoute } from "next";
import {
  getCategoriesStrictFromServer,
  getCollectionSitemapEntriesFromServer,
  getProductSitemapEntriesFromServer,
  getVacancyListFromServer,
  getVehicleCatalogOptionsWithCompatibleProductsFromServer,
  getVehicleListingSitemapEntriesFromServer,
} from "@/lib/api/server";
import { buildVehicleCatalogSlug } from "@/lib/api/vehicle-catalog";
import { getAlternateLanguages } from "@/lib/seo";
import { buildVehicleListingSlug } from "@/lib/api/vehicle-listings";
import { routing } from "@/i18n/routing";

// Admin/auth/account pages are deliberately excluded — they're not public
// content (see robots.ts, which also disallows them from crawling).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, products, vehicleListings, vacancies, fitmentVehicles, collections] = await Promise.all([
    // Strict: a backend outage fails the sitemap (5xx, crawlers retry) instead
    // of publishing one without any category/product URLs.
    getCategoriesStrictFromServer(),
    getProductSitemapEntriesFromServer(),
    getVehicleListingSitemapEntriesFromServer(),
    getVacancyListFromServer(),
    getVehicleCatalogOptionsWithCompatibleProductsFromServer(),
    // Only live collections — an expired one redirects to /shop.
    getCollectionSitemapEntriesFromServer(),
  ]);
  const entries: MetadataRoute.Sitemap = [];

  const homeLanguages = getAlternateLanguages("/");
  for (const locale of routing.locales) {
    entries.push({ url: homeLanguages[locale], alternates: { languages: homeLanguages } });
  }

  // Static nav pages — no DB-backed updatedAt to source lastModified from
  // (unlike categories/products/listings below), so left unset, same as home.
  const staticPages = ["/catalog", "/vehicle-search", "/service", "/special-order", "/tow-truck", "/drive", "/about", "/faq", "/vacancies", "/contact", "/terms", "/privacy", "/cookies", "/shipping"];
  for (const pathname of staticPages) {
    const languages = getAlternateLanguages(pathname);
    for (const locale of routing.locales) {
      entries.push({ url: languages[locale], alternates: { languages } });
    }
  }

  for (const category of categories) {
    const languages = getAlternateLanguages(`/${category.slug}`);
    for (const locale of routing.locales) {
      entries.push({
        url: languages[locale],
        alternates: { languages },
        lastModified: category.updatedAt,
      });
    }
  }

  for (const collection of collections) {
    const languages = getAlternateLanguages(`/collections/${collection.slug}`);
    for (const locale of routing.locales) {
      entries.push({ url: languages[locale], alternates: { languages }, lastModified: collection.updatedAt });
    }
  }

  for (const product of products) {
    const languages = getAlternateLanguages(`/${product.category.slug}/${product.slug}`);
    for (const locale of routing.locales) {
      entries.push({
        url: languages[locale],
        alternates: { languages },
        lastModified: product.updatedAt,
      });
    }
  }

  for (const listing of vehicleListings) {
    const languages = getAlternateLanguages(
      `/${listing.vehicleCatalog.category.slug}/${buildVehicleListingSlug(listing)}`,
    );
    for (const locale of routing.locales) {
      entries.push({
        url: languages[locale],
        alternates: { languages },
        lastModified: listing.updatedAt,
      });
    }
  }

  // "Parts for <vehicle>" pages — only vehicles at least one product fits
  // (an empty one is noindex anyway).
  for (const vehicle of fitmentVehicles) {
    const languages = getAlternateLanguages(`/compatible-products/${buildVehicleCatalogSlug(vehicle)}`);
    for (const locale of routing.locales) {
      entries.push({ url: languages[locale], alternates: { languages } });
    }
  }

  for (const vacancy of vacancies) {
    const languages = getAlternateLanguages(`/vacancies/${vacancy.slug}`);
    for (const locale of routing.locales) {
      entries.push({
        url: languages[locale],
        alternates: { languages },
        lastModified: vacancy.updatedAt,
      });
    }
  }

  return entries;
}
