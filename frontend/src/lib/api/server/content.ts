import "server-only";
import type { DriveMenuItem } from "../drive-menu";
import type { SpecialOrderItem } from "../special-order-items";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { PUBLIC_STATIC_CACHE_SECONDS, fetchFromServer, fetchPublicCacheable, withPublicFallback, withUnavailableError } from "./core";
import type { Category } from "../categories";
import type { HeroSlide } from "../hero-slides";
import type { Collection, CollectionCard, CollectionHeaderLink, PublicCollection } from "../collections";
import type { SpecialOffer } from "../special-offers";
import type { TeamMember } from "../team-members";
import type { GalleryImage, GalleryPage } from "../gallery-images";
import type { PublicBank } from "../banks";
import type { HomepageSection } from "../homepage-sections";
import type { CompanyInfo, WeekDay } from "../company-info";
import type { Terms } from "../terms";
import type { PrivacyPolicy } from "../privacy-policy";
import type { ShippingPolicy } from "../shipping-policy";
import type { PublicDeliveryInfo } from "../settings";
import type { Faq } from "../faq";
import type { Vacancy } from "../vacancies";
import type { PublicServiceType } from "../service-types";
import {
  EMPTY_VEHICLE_SEARCH_DATA,
  compactVehicleSearchOptions,
  type VehicleCatalogOption,
  type VehicleSearchData,
} from "../vehicle-catalog";

// Admin-edited site content (categories, company info, legal pages, FAQ, vacancies, hero slides, team, homepage sections).

// Guest storefront navigation reads this on literally every page — cached
// across requests with no expiry: it only changes through the admin
// categories page, which revalidates the "categories" tag after every
// create/edit/delete (CategoriesManager.tsx), and the admin "clear cache"
// button revalidates it too (after seeds or direct DB edits).
const getCachedCategories = unstable_cache(
  () =>
    fetchPublicCacheable<{ categories: Category[] }, Category[]>("/categories", {
      fallback: [],
      extract: (data) => data.categories,
    }),
  ["categories"],
  { revalidate: false, tags: ["categories"] },
);
export const getCategoriesFromServer = cache(withPublicFallback(getCachedCategories));
// Same data, but throws (→ 5xx) when the backend is down and nothing is
// cached — for public pages that would otherwise 404 on an empty list
// (category/item pages) and for the sitemap (which would publish empty).
export const getCategoriesStrictFromServer = cache(withUnavailableError(getCachedCategories));

const WEEK_DAYS: WeekDay[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

const COMPANY_INFO_FALLBACK: CompanyInfo = {
  id: 0,
  name: "",
  logoUrl: null,
  city: null,
  street: null,
  phone: null,
  whatsappPhone: null,
  email: null,
  facebookUrl: null,
  instagramUrl: null,
  youtubeUrl: null,
  tiktokUrl: null,
  latitude: null,
  longitude: null,
  workingHours: WEEK_DAYS.map((dayOfWeek) => ({
    dayOfWeek,
    isClosed: true,
    openTime: null,
    closeTime: null,
  })),
  isOpenNow: false,
  whatsappChatEnabled: false,
  updatedAt: new Date(0).toISOString(),
};

// The Footer and Contact page read this on every guest page load — cached
// across requests, same reasoning as getCategoriesFromServer above.
const getCachedCompanyInfo = unstable_cache(
  () =>
    fetchPublicCacheable<{ companyInfo: CompanyInfo }, CompanyInfo>("/company-info", {
      fallback: COMPANY_INFO_FALLBACK,
      extract: (data) => data.companyInfo,
    }),
  ["company-info"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["company-info"] },
);
export const getCompanyInfoFromServer = cache(withPublicFallback(getCachedCompanyInfo));

// The guest /terms page reads this on every load — cached across requests,
// same reasoning as getCategoriesFromServer above.
const getCachedTerms = unstable_cache(
  () =>
    fetchPublicCacheable<{ terms: Terms }, Terms>("/terms", {
      fallback: { id: 0, content: { ka: "", en: "", ru: "" }, updatedAt: new Date(0).toISOString() },
      extract: (data) => data.terms,
    }),
  ["terms"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["terms"] },
);
export const getTermsFromServer = cache(withPublicFallback(getCachedTerms));

// The guest /privacy page reads this on every load — cached across requests,
// same reasoning as getCategoriesFromServer above.
const getCachedPrivacyPolicy = unstable_cache(
  () =>
    fetchPublicCacheable<{ privacyPolicy: PrivacyPolicy }, PrivacyPolicy>("/privacy-policy", {
      fallback: { id: 0, content: { ka: "", en: "", ru: "" }, updatedAt: new Date(0).toISOString() },
      extract: (data) => data.privacyPolicy,
    }),
  ["privacy-policy"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["privacy-policy"] },
);
export const getPrivacyPolicyFromServer = cache(withPublicFallback(getCachedPrivacyPolicy));

// The guest /faq page reads this on every load — cached across requests,
// same reasoning as getCategoriesFromServer above.
const getCachedFaqList = unstable_cache(
  () =>
    fetchPublicCacheable<{ items: Faq[] }, Faq[]>("/faq/public", {
      fallback: [],
      extract: (data) => data.items,
    }),
  ["faq-public"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["faq-public"] },
);
export const getFaqListFromServer = cache(withPublicFallback(getCachedFaqList));

// The guest /service page's list of what the workshop does — cached across
// requests like the other admin-edited public content above.
const getCachedPublicServiceTypes = unstable_cache(
  () =>
    fetchPublicCacheable<{ items: PublicServiceType[] }, PublicServiceType[]>("/service-types/public", {
      fallback: [],
      extract: (data) => data.items,
    }),
  ["service-types-public"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["service-types-public"] },
);
export const getPublicServiceTypesFromServer = cache(withPublicFallback(getCachedPublicServiceTypes));

// The whole vehicle catalog for the storefront's vehicle pickers (home hero
// search, checkout compatibility check). Public and identical for every
// visitor, so cached ACROSS requests, and compacted (VehicleSearchData —
// brands/models once, entries as ids) before it's serialized into the page;
// the client expands it back (expandVehicleSearchOptions).
const getCachedVehicleSearchOptions = unstable_cache(
  () =>
    fetchPublicCacheable<{ items: VehicleCatalogOption[] }, VehicleSearchData>("/vehicle-catalog/options", {
      fallback: EMPTY_VEHICLE_SEARCH_DATA,
      extract: (data) => compactVehicleSearchOptions(data.items),
    }),
  ["vehicle-search-options-v2"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["vehicle-catalog"] },
);
export const getVehicleSearchOptionsFromServer = cache(withPublicFallback(getCachedVehicleSearchOptions));

// Admin — every FAQ entry, including inactive ones (see the admin FAQ
// manager). Distinct from getFaqListFromServer's public/active-only list,
// same split as getBanksFromServer vs getPublicBanksFromServer.
export const getAllFaqsFromServer = cache(async (): Promise<Faq[]> => {
  return fetchFromServer<{ items: Faq[] }, Faq[]>("/faq", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Public endpoint (the guest /vacancies page reads this) — must not bail
// out just because there's no admin session cookie, same fix as
// getCategoriesFromServer.
export const getVacancyListFromServer = cache(async (): Promise<Vacancy[]> => {
  return fetchFromServer<{ items: Vacancy[] }, Vacancy[]>("/vacancies/public", {
    fallback: [],
    extract: (data) => data.items,
  });
});

// Public endpoint (the guest /vacancies/[slug] detail page) — an inactive or
// missing vacancy both 404, which fetchFromServer's catch collapses to this
// same `null` fallback, so the page can call notFound() either way.
export const getVacancyBySlugFromServer = cache(async (slug: string): Promise<Vacancy | null> => {
  return fetchFromServer<{ item: Vacancy }, Vacancy | null>(`/vacancies/by-slug/${slug}`, {
    fallback: null,
    throwIfUnavailable: true,
    extract: (data) => data.item,
  });
});

// Admin — every vacancy, including inactive ones (see the admin vacancies
// manager). Distinct from getVacancyListFromServer's public/active-only
// list, same split as getFaqListFromServer vs getAllFaqsFromServer.
export const getAllVacanciesFromServer = cache(async (): Promise<Vacancy[]> => {
  return fetchFromServer<{ items: Vacancy[] }, Vacancy[]>("/vacancies", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

export const getHeroSlidesFromServer = cache(async (): Promise<HeroSlide[]> => {
  return fetchFromServer<{ items: HeroSlide[] }, HeroSlide[]>("/hero-slides", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Public endpoint (the homepage hero) — must not bail out just because
// there's no admin session cookie, same fix as getCategoriesFromServer.
export const getPublicHeroSlidesFromServer = cache(async (): Promise<HeroSlide[]> => {
  return fetchFromServer<{ items: HeroSlide[] }, HeroSlide[]>("/hero-slides/public", {
    fallback: [],
    extract: (data) => data.items,
  });
});

export const getTeamMembersFromServer = cache(async (): Promise<TeamMember[]> => {
  return fetchFromServer<{ items: TeamMember[] }, TeamMember[]>("/team-members", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

export const getDriveMenuFromServer = cache(async (): Promise<DriveMenuItem[]> => {
  return fetchFromServer<{ items: DriveMenuItem[] }, DriveMenuItem[]>("/drive-menu", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

export const getSpecialOrderItemsFromServer = cache(async (): Promise<SpecialOrderItem[]> => {
  return fetchFromServer<{ items: SpecialOrderItem[] }, SpecialOrderItem[]>("/special-order-items", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Public endpoint (the /special-order page) — no admin session needed.
export const getPublicSpecialOrderItemsFromServer = cache(async (): Promise<SpecialOrderItem[]> => {
  return fetchFromServer<{ items: SpecialOrderItem[] }, SpecialOrderItem[]>("/special-order-items/public", {
    fallback: [],
    extract: (data) => data.items,
  });
});

// Public endpoint (the /drive page) — no admin session needed.
export const getPublicDriveMenuFromServer = cache(async (): Promise<DriveMenuItem[]> => {
  return fetchFromServer<{ items: DriveMenuItem[] }, DriveMenuItem[]>("/drive-menu/public", {
    fallback: [],
    extract: (data) => data.items,
  });
});

export const getGalleryImagesFromServer = cache(async (): Promise<GalleryImage[]> => {
  return fetchFromServer<{ items: GalleryImage[] }, GalleryImage[]>("/gallery-images", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Public endpoint — one page's admin-managed gallery (/about, /service,
// /drive); empty = the page hides its gallery section.
export const getPublicGalleryFromServer = cache(async (page: GalleryPage): Promise<GalleryImage[]> => {
  return fetchFromServer<{ items: GalleryImage[] }, GalleryImage[]>(`/gallery-images/public?page=${page}`, {
    fallback: [],
    extract: (data) => data.items,
  });
});

// Public endpoint (the /about page) — must not bail out just because
// there's no admin session cookie, same fix as getCategoriesFromServer.
export const getPublicTeamMembersFromServer = cache(async (): Promise<TeamMember[]> => {
  return fetchFromServer<{ items: TeamMember[] }, TeamMember[]>("/team-members/public", {
    fallback: [],
    extract: (data) => data.items,
  });
});

// Public endpoint (the checkout page's bank picker) — must not bail out
// just because there's no admin session cookie, same fix as
// getPublicHeroSlidesFromServer.
export const getPublicBanksFromServer = cache(async (): Promise<PublicBank[]> => {
  return fetchFromServer<{ items: PublicBank[] }, PublicBank[]>("/banks/public", {
    fallback: [],
    extract: (data) => data.items,
  });
});

export const getHomepageSectionsFromServer = cache(async (): Promise<HomepageSection[]> => {
  return fetchFromServer<{ items: HomepageSection[] }, HomepageSection[]>("/homepage-sections", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Public endpoint (the homepage reads this) — must not bail out just
// because there's no admin session cookie, same fix as
// getCategoriesFromServer.
export const getPublicHomepageSectionsFromServer = cache(async (): Promise<HomepageSection[]> => {
  return fetchFromServer<{ items: HomepageSection[] }, HomepageSection[]>(
    "/homepage-sections/public",
    { fallback: [], extract: (data) => data.items },
  );
});

// Storefront item counts per category, rolled up over subcategories
// (products, or vehicle listings for transport) — the homepage categories
// section's numbers and the category page's subcategory filter (empty ones
// are hidden). Deliberately no cross-request cache here: the backend caches
// it in memory and drops that copy on every write that changes a count, so
// a second, untagged copy here only kept stale numbers alive. {} = unknown
// (callers then show every subcategory).
export const getCategoryItemCountsFromServer = cache(async (): Promise<Record<number, number>> => {
  return fetchFromServer<{ items: { categoryId: number; count: number }[] }, Record<number, number>>(
    "/categories/item-counts",
    {
      fallback: {},
      extract: (data) => Object.fromEntries(data.items.map((item) => [item.categoryId, item.count])),
    },
  );
});

// The /shipping ("delivery & returns") page — same cross-request caching as
// the privacy policy above (revalidated on admin save, tag "shipping-policy").
const getCachedShippingPolicy = unstable_cache(
  () =>
    fetchPublicCacheable<{ shippingPolicy: ShippingPolicy }, ShippingPolicy>("/shipping-policy", {
      fallback: { id: 0, content: { ka: "", en: "", ru: "" }, updatedAt: new Date(0).toISOString() },
      extract: (data) => data.shippingPolicy,
    }),
  ["shipping-policy"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["shipping-policy"] },
);
export const getShippingPolicyFromServer = cache(withPublicFallback(getCachedShippingPolicy));

// Delivery prices/times + return window for the product page and cart info
// block (public, admin-edited in Settings → delivery). null when unavailable
// — the block then just isn't shown.
const getCachedDeliveryInfo = unstable_cache(
  () =>
    fetchPublicCacheable<PublicDeliveryInfo, PublicDeliveryInfo | null>("/settings/delivery-info", {
      fallback: null,
      extract: (data) => data,
    }),
  ["delivery-info"],
  { revalidate: PUBLIC_STATIC_CACHE_SECONDS, tags: ["delivery-info"] },
);
const getDeliveryInfoWithFallback = withPublicFallback(getCachedDeliveryInfo);

// A cache entry written before a field existed keeps its old shape until it's
// refreshed — an entry from before the per-method checkout switches had no
// `methods` at all, and every product page that read `methods.courier`
// crashed. Missing switches default to enabled, the same fallback
// CheckoutManager uses when delivery info is unavailable.
const DEFAULT_DELIVERY_METHODS: PublicDeliveryInfo["methods"] = {
  courier: true,
  pickup: true,
  card: true,
  onDelivery: true,
  inStore: true,
};

export const getDeliveryInfoFromServer = cache(async (): Promise<PublicDeliveryInfo | null> => {
  const info = await getDeliveryInfoWithFallback();
  if (!info) return null;
  return { ...info, methods: { ...DEFAULT_DELIVERY_METHODS, ...info.methods } };
});

// Admin collections list (also feeds the hero-slide form's COLLECTION picker).
export const getCollectionsFromServer = cache(async (): Promise<Collection[]> => {
  return fetchFromServer<{ items: Collection[] }, Collection[]>("/collections", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// The /collections/{slug} page: null = no such collection (→ 404); isLive
// false = it exists but isn't showing (→ redirect to /shop). Uncached, so a
// collection switched off or expired stops showing immediately.
export const getPublicCollectionFromServer = cache(
  async (slug: string): Promise<{ isLive: boolean; item: PublicCollection | null } | null> => {
    return fetchFromServer<{ isLive: boolean; item: PublicCollection | null }, { isLive: boolean; item: PublicCollection | null } | null>(
      `/collections/public/${encodeURIComponent(slug)}`,
      { fallback: null, extract: (data) => data, throwIfUnavailable: true },
    );
  },
);

// The header's highlighted collection link ("შავი პარასკევი") — null when
// no collection is marked for the header or it isn't live.
// Public and the same for every visitor, but read by the header on EVERY
// page — cached across requests instead of one backend call per page view.
// Short TTL because "live" also depends on the collection's start/end
// dates (and the daily expiry job); admin saves drop it at once via the
// "collection-header" tag (CollectionFormModal / CollectionsManager).
const getCachedCollectionHeaderLink = unstable_cache(
  () =>
    fetchPublicCacheable<{ item: CollectionHeaderLink | null }, CollectionHeaderLink | null>(
      "/collections/public/header",
      { fallback: null, extract: (data) => data.item },
    ),
  ["collection-header"],
  { revalidate: 60, tags: ["collection-header"] },
);
export const getCollectionHeaderLinkFromServer = cache(withPublicFallback(getCachedCollectionHeaderLink));

// The homepage NEEDS section's cards — the live ones among `ids`, in order.
export const getCollectionCardsFromServer = cache(async (ids: number[]): Promise<CollectionCard[]> => {
  if (ids.length === 0) return [];
  return fetchFromServer<{ items: CollectionCard[] }, CollectionCard[]>("/collections/public/cards", {
    params: { ids: ids.join(",") },
    fallback: [],
    extract: (data) => data.items,
  });
});

export const getCollectionSitemapEntriesFromServer = cache(
  async (): Promise<{ slug: string; updatedAt: string }[]> => {
    return fetchFromServer<{ items: { slug: string; updatedAt: string }[] }, { slug: string; updatedAt: string }[]>(
      "/collections/public/sitemap",
      { fallback: [], extract: (data) => data.items },
    );
  },
);

export const getSpecialOffersFromServer = cache(async (): Promise<SpecialOffer[]> => {
  return fetchFromServer<{ items: SpecialOffer[] }, SpecialOffer[]>("/special-offers", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Homepage SPECIAL_OFFERS section — live offers only, uncached so an offer
// disappears the moment it ends.
export const getPublicSpecialOffersFromServer = cache(async (limit: number): Promise<SpecialOffer[]> => {
  return fetchFromServer<{ items: SpecialOffer[] }, SpecialOffer[]>("/special-offers/public", {
    params: { limit },
    fallback: [],
    extract: (data) => data.items,
  });
});
