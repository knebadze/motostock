import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  getCategoriesStrictFromServer,
  getCategorySlugRedirectFromServer,
  getCompanyInfoFromServer,
  getDeliveryInfoFromServer,
  getFrequentlyBoughtTogetherFromServer,
  getMyGarageFromServer,
  getProductSlugRedirectFromServer,
  getProductDetailFromServer,
  getSimilarProductsFromServer,
  getVehicleListingFromServer,
  getSimilarVehicleListingsFromServer,
  getVehicleSearchOptionsFromServer,
  getViewedTogetherFromServer,
} from "@/lib/api/server";
import { buildVehicleListingSlug, parseVehicleListingIdFromSlug } from "@/lib/api/vehicle-listings";
import {
  EMPTY_VEHICLE_SEARCH_DATA,
  buildVehicleCatalogSlug,
  expandVehicleSearchOptions,
  type VehicleSearchOption,
} from "@/lib/api/vehicle-catalog";
import { localizedLookupName } from "@/lib/api/lookups";
import {
  getAncestorChain,
  getOnlinePurchaseBlockedCategoryIds,
  getVehicleFitmentDisabledCategoryIds,
  isVehicleCategory,
} from "@/lib/categories-tree";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { resolveMediaUrl } from "@/lib/api/client";
import { siteConfig } from "@/config/site";
import { SELECTED_VEHICLE_COOKIE } from "@/lib/vehicle-selection";
import { JsonLd } from "@/components/shared/JsonLd";
import { ProductDetailPage } from "@/components/shop/product-detail/ProductDetailPage";
import { VehicleListingDetailPage } from "@/components/shop/vehicle-listing-detail/VehicleListingDetailPage";
import { SimilarVehicleListings } from "@/components/shop/vehicle-listing-detail/SimilarVehicleListings";
import { SimilarProducts } from "@/components/shop/product-detail/SimilarProducts";
import { FrequentlyBoughtTogether } from "@/components/shop/product-detail/FrequentlyBoughtTogether";
import { ViewedTogether } from "@/components/shop/product-detail/ViewedTogether";
import { DeliveryInfoBlock } from "@/components/shop/product-detail/DeliveryInfoBlock";
import { VehicleFitBadge, type FitVehicle } from "@/components/shop/product-detail/VehicleFitBadge";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { permanentRedirect } from "@/i18n/navigation";
import { formatPrice, formatVehicleCatalogLabel } from "@/lib/format";
import { sanitizeRichText } from "@/lib/sanitize-html";

type Locale = "ka" | "en" | "ru";
type PageParams = { locale: Locale; categorySlug: string; itemSlug: string };

// Admin-authored rich text, sanitized here on the server (DOMPurify stays
// out of the client bundle) — same as the FAQ/terms/vacancy pages.
function localizedHtml(html: string | null | undefined): string | null {
  return html ? sanitizeRichText(html) : null;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function resolveIsVehicleCategory(categorySlug: string): Promise<boolean> {
  const categories = await getCategoriesStrictFromServer();
  const category = categories.find((item) => item.slug === categorySlug);
  return category ? isVehicleCategory(categories, category.id) : false;
}

// Condition lookup key (NEW / USED) → schema.org itemCondition.
function schemaItemCondition(key: string | undefined): string | undefined {
  if (key === "NEW") return "https://schema.org/NewCondition";
  if (key === "USED") return "https://schema.org/UsedCondition";
  return undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<PageParams>;
}): Promise<Metadata> {
  const { locale, categorySlug, itemSlug } = await params;

  if (await resolveIsVehicleCategory(categorySlug)) {
    const id = parseVehicleListingIdFromSlug(itemSlug);
    const listing = id != null ? await getVehicleListingFromServer(id) : null;
    if (!listing) return {};

    const title = [listing.vehicleCatalog.brand.name, listing.vehicleCatalog.model.name]
      .filter(Boolean)
      .join(" ");
    const fullTitle = `${title} — ${siteConfig.name}`;
    const rawDescription =
      locale === "en" ? listing.descriptionEn : locale === "ru" ? listing.descriptionRu : listing.descriptionKa;
    const description = rawDescription ? stripHtml(rawDescription).slice(0, 200) : fullTitle;
    // Always the canonical slugged form (see buildVehicleListingSlug), even
    // when this exact request came in on the older bare-id URL — that's what
    // makes the canonical tag below actually do its job of pointing crawlers
    // at the one preferred URL instead of leaving both live paths as
    // equally-valid duplicates.
    const pathname = `/${listing.vehicleCatalog.category.slug}/${buildVehicleListingSlug(listing)}`;
    // Link previews lead with the price (+ year in the title) — what someone
    // sharing a bike in a chat actually wants the other person to see.
    const shareTitle = `${title} ${listing.year} — ${siteConfig.name}`;
    const sharePrice = formatPrice(
      listing.activeDiscount?.discountPrice ?? listing.price,
      listing.priceCurrency,
    );

    return {
      title: { absolute: fullTitle },
      description,
      alternates: {
        canonical: buildCanonicalUrl(pathname, locale),
        languages: getAlternateLanguages(pathname),
      },
      ...(await buildSocialMetadata({
        locale,
        title: shareTitle,
        description: `${sharePrice} · ${description}`,
        pathname,
        imageSrc: listing.images[0]?.imageUrl ?? listing.vehicleCatalog.imageUrl,
      })),
    };
  }

  // Same vehicleCatalogId as the page body below, so both calls share one
  // cached request — see getProductDetailFromServer for why that matters
  // (the endpoint counts a view per call).
  const selectedVehicleCatalogId = (await cookies()).get(SELECTED_VEHICLE_COOKIE)?.value;
  const product = await getProductDetailFromServer(itemSlug, selectedVehicleCatalogId);
  if (!product) return {};

  // metaTitle is the FULL page title, not just the product name — the admin
  // form's auto-fill already bakes in "| siteConfig.name" within its 70-char
  // budget (ProductForm.tsx's handleNameChange), same as metaDescription
  // below is used as-is rather than wrapped in more text. Without this `??`,
  // an admin-authored meta title was silently discarded and this generic
  // fallback used instead, no matter what the SEO tab had saved.
  // Per-locale meta (each language's page gets its own), falling back to
  // that locale's name/description — never to another language's meta.
  const localizedMetaTitle =
    locale === "en" ? product.metaTitleEn : locale === "ru" ? product.metaTitleRu : product.metaTitleKa;
  const localizedMetaDescription =
    locale === "en"
      ? product.metaDescriptionEn
      : locale === "ru"
        ? product.metaDescriptionRu
        : product.metaDescriptionKa;
  const title = localizedMetaTitle ?? `${product.name[locale]} — ${siteConfig.name}`;
  const rawDescription =
    localizedMetaDescription ??
    (locale === "en" ? product.descriptionEn : locale === "ru" ? product.descriptionRu : product.descriptionKa);
  const description = rawDescription ? stripHtml(rawDescription).slice(0, 200) : title;
  const pathname = `/${product.category.slug}/${itemSlug}`;
  // Link previews lead with the price shoppers would actually pay (the
  // cheapest active variant, discounted if on sale).
  const lowestPrice = Math.min(
    ...product.variants.map((variant) => variant.activeDiscount?.discountPrice ?? variant.price),
  );
  const shareDescription = Number.isFinite(lowestPrice) ? `${formatPrice(lowestPrice)} · ${description}` : description;

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: buildCanonicalUrl(pathname, locale),
      languages: getAlternateLanguages(pathname),
    },
    ...(await buildSocialMetadata({
      locale,
      title,
      description: shareDescription,
      pathname,
      imageSrc: product.variants[0]?.images[0]?.imageUrl ?? product.imageUrl,
    })),
  };
}

// The recommendation sections stream in after the product/listing itself
// (each inside its own <Suspense>, see below): they used to be awaited
// before anything rendered, adding a round trip of ranking queries to every
// detail page's time-to-first-byte.
async function CompanionRecommendations({
  productId,
  vehicleCatalogId,
  bundleProductIds,
}: {
  productId: number;
  vehicleCatalogId: string | undefined;
  // What the "ერთად შეძენა" bundle above already shows (admin-curated +
  // tag companions) — left out of the algorithmic carousel so nothing
  // appears twice.
  bundleProductIds: number[];
}) {
  const [frequentlyBoughtTogether, viewedTogether] = await Promise.all([
    getFrequentlyBoughtTogetherFromServer(productId, vehicleCatalogId),
    getViewedTogetherFromServer(productId, vehicleCatalogId),
  ]);
  // Explicit keys: this server component's fragment reaches the client
  // ProductDetailPage as a slot, where RSC hands it over as an array — keyless
  // siblings there trigger React's "unique key" warning.
  return (
    <>
      <FrequentlyBoughtTogether
        key="frequently-bought-together"
        products={frequentlyBoughtTogether.filter((item) => !bundleProductIds.includes(item.id))}
      />
      <ViewedTogether key="viewed-together" products={viewedTogether} />
    </>
  );
}

async function SimilarProductsSection({
  productId,
  vehicleCatalogId,
}: {
  productId: number;
  vehicleCatalogId: string | undefined;
}) {
  const similarProducts = await getSimilarProductsFromServer(productId, vehicleCatalogId);
  return <SimilarProducts products={similarProducts} />;
}

async function SimilarListingsSection({ categoryId, listingId }: { categoryId: number; listingId: number }) {
  const similarListings = await getSimilarVehicleListingsFromServer(categoryId, listingId);
  return <SimilarVehicleListings listings={similarListings} />;
}

export default async function ItemDetailRoute({ params }: { params: Promise<PageParams> }) {
  const { locale, categorySlug, itemSlug } = await params;

  const categories = await getCategoriesStrictFromServer();
  const category = categories.find((item) => item.slug === categorySlug);
  if (!category) {
    // A renamed category's old URL — 301 to its current slug (the item
    // itself is re-checked on the next request).
    const moved = await getCategorySlugRedirectFromServer(categorySlug);
    if (moved) {
      permanentRedirect({ href: `/${moved.slug}/${itemSlug}`, locale });
    }
    notFound();
  }

  if (isVehicleCategory(categories, category.id)) {
    const id = parseVehicleListingIdFromSlug(itemSlug);
    // Together, not one after the other (company info and translations
    // don't depend on the listing; both are cached).
    const [tNav, listing, listingCompanyInfo] = await Promise.all([
      getTranslations({ locale, namespace: "Nav" }),
      id != null ? getVehicleListingFromServer(id) : Promise.resolve(null),
      getCompanyInfoFromServer(),
    ]);
    if (!listing) {
      notFound();
    }

    // Only the id is read from the URL, so any category path or slug prefix
    // used to render the same listing — duplicates the canonical tag only
    // hinted at. Now one URL: everything else 301s to it (also covers old
    // bare-id links and a renamed brand/model).
    const canonicalCategorySlug = listing.vehicleCatalog.category.slug;
    const canonicalItemSlug = buildVehicleListingSlug(listing);
    if (categorySlug !== canonicalCategorySlug || itemSlug !== canonicalItemSlug) {
      permanentRedirect({ href: `/${canonicalCategorySlug}/${canonicalItemSlug}`, locale });
    }

    const breadcrumbChain = getAncestorChain(categories, listing.vehicleCatalog.category.id);
    // Category switched off for online purchase (admin) — "visit the
    // showroom" instead of add-to-cart.
    const purchasableOnline = !getOnlinePurchaseBlockedCategoryIds(categories).has(listing.vehicleCatalog.category.id);

    const title = [listing.vehicleCatalog.brand.name, listing.vehicleCatalog.model.name]
      .filter(Boolean)
      .join(" ");
    const pathname = `/${listing.vehicleCatalog.category.slug}/${buildVehicleListingSlug(listing)}`;
    const canonicalUrl = getAlternateLanguages(pathname)[locale];
    const images = listing.images
      .map((image) => resolveMediaUrl(image.imageUrl))
      .filter((url): url is string => Boolean(url));

    const listingCondition = schemaItemCondition(listing.condition?.key);
    const vehicleJsonLd = {
      "@context": "https://schema.org",
      // Vehicle (a Product subtype) unlocks the vehicle properties below.
      "@type": ["Product", "Vehicle"],
      model: listing.vehicleCatalog.model.name,
      vehicleModelDate: String(listing.year),
      mileageFromOdometer:
        listing.mileageKm != null
          ? { "@type": "QuantitativeValue", value: listing.mileageKm, unitCode: "KMT" }
          : undefined,
      itemCondition: listingCondition,
      name: title,
      image: images.length > 0 ? images : undefined,
      description: (() => {
        const raw =
          locale === "en"
            ? listing.descriptionEn
            : locale === "ru"
              ? listing.descriptionRu
              : listing.descriptionKa;
        return raw ? stripHtml(raw) : undefined;
      })(),
      brand: { "@type": "Brand", name: listing.vehicleCatalog.brand.name },
      offers: {
        "@type": "Offer",
        // price/discountPrice are stored in the listing's own currency (an
        // admin can price a listing in GEL or USD), so the currency must come
        // from the listing too — a hardcoded "GEL" told Google a $8,000 bike
        // cost ₾8,000.
        priceCurrency: listing.priceCurrency,
        price: listing.activeDiscount?.discountPrice ?? listing.price,
        // The listing's own status wins (an admin marks a bike SOLD/RESERVED
        // without necessarily zeroing its stock).
        availability:
          listing.status?.key === "SOLD"
            ? "https://schema.org/SoldOut"
            : listing.status?.key === "RESERVED"
              ? "https://schema.org/LimitedAvailability"
              : listing.stockQuantity <= 0
                ? "https://schema.org/OutOfStock"
                : purchasableOnline
                  ? "https://schema.org/InStock"
                  : "https://schema.org/InStoreOnly",
        itemCondition: listingCondition,
        url: canonicalUrl,
      },
    };

    const breadcrumbJsonLd = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: tNav("home"),
          item: getAlternateLanguages("/")[locale],
        },
        ...breadcrumbChain.map((ancestor, index) => ({
          "@type": "ListItem",
          position: index + 2,
          name: ancestor.name[locale],
          item: getAlternateLanguages(`/${ancestor.slug}`)[locale],
        })),
        {
          "@type": "ListItem",
          position: breadcrumbChain.length + 2,
          name: title,
          item: canonicalUrl,
        },
      ],
    };

    return (
      <>
        <JsonLd data={vehicleJsonLd} />
        <JsonLd data={breadcrumbJsonLd} />
        <VehicleListingDetailPage
          // Descriptions (all three languages) dropped from what's
          // serialized to the browser — the current one is passed sanitized.
          listing={{ ...listing, descriptionKa: null, descriptionEn: null, descriptionRu: null }}
          breadcrumbChain={breadcrumbChain}
          purchasableOnline={purchasableOnline}
          similarListings={
            <Suspense fallback={null}>
              <SimilarListingsSection categoryId={listing.vehicleCatalog.category.id} listingId={listing.id} />
            </Suspense>
          }
          descriptionHtml={localizedHtml(
            locale === "en" ? listing.descriptionEn : locale === "ru" ? listing.descriptionRu : listing.descriptionKa,
          )}
          pageUrl={canonicalUrl}
          whatsappPhone={listingCompanyInfo.whatsappPhone || listingCompanyInfo.phone || null}
          whatsappChatEnabled={listingCompanyInfo.whatsappChatEnabled}
        />
      </>
    );
  }

  const selectedVehicleCatalogId = (await cookies()).get(SELECTED_VEHICLE_COOKIE)?.value;
  // Fetched alongside the product rather than after it: translations, and
  // the (cached) delivery / company info the purchase block may need —
  // whether it does is only known once the product's category is.
  const [tNav, product, cachedDeliveryInfo, cachedCompanyInfo] = await Promise.all([
    getTranslations({ locale, namespace: "Nav" }),
    getProductDetailFromServer(itemSlug, selectedVehicleCatalogId),
    getDeliveryInfoFromServer(),
    getCompanyInfoFromServer(),
  ]);
  if (!product) {
    // A renamed product's old slug — 301 to its current URL.
    const moved = await getProductSlugRedirectFromServer(itemSlug);
    if (moved) {
      permanentRedirect({ href: `/${moved.categorySlug}/${moved.slug}`, locale });
    }
    notFound();
  }
  // Products are looked up by slug alone, so the same product used to
  // render under any category in the path — 301 to its real one.
  if (product.category.slug !== categorySlug) {
    permanentRedirect({ href: `/${product.category.slug}/${product.slug}`, locale });
  }

  const productCategory = categories.find((item) => item.slug === product.category.slug);
  const breadcrumbChain = productCategory ? getAncestorChain(categories, productCategory.id) : [];
  // Categories switched off for online purchase (admin) — the product's own
  // (add-to-cart vs "visit the showroom") and its buy-together companions'.
  const onlinePurchaseBlockedCategoryIds = getOnlinePurchaseBlockedCategoryIds(categories);
  const purchasableOnline = !productCategory || !onlinePurchaseBlockedCategoryIds.has(productCategory.id);
  // Vehicle-independent category (e.g. helmets) — no compatibility list.
  const vehicleFitmentEnabled =
    !productCategory || !getVehicleFitmentDisabledCategoryIds(categories).has(productCategory.id);
  // The fit badge only makes sense when the product has fitment data at all
  // — without any it fits nothing and would always say "doesn't fit".
  const showFitBadge = vehicleFitmentEnabled && (product.fitments.length > 0 || product.fitmentRules.length > 0);

  const deliveryInfo = purchasableOnline ? cachedDeliveryInfo : null;
  const companyInfo = purchasableOnline ? cachedCompanyInfo : null;
  const [vehicleOptions, garage] = await Promise.all([
    showFitBadge && selectedVehicleCatalogId ? getVehicleSearchOptionsFromServer() : EMPTY_VEHICLE_SEARCH_DATA,
    showFitBadge ? getMyGarageFromServer() : [],
  ]);
  const pickupAddress = companyInfo
    ? [companyInfo.city ? localizedLookupName(companyInfo.city, locale) : null, companyInfo.street]
        .filter(Boolean)
        .join(", ") || null
    : null;
  const toFitVehicle = (entry: VehicleSearchOption): FitVehicle => ({
    id: entry.id,
    label: formatVehicleCatalogLabel(entry),
    slug: buildVehicleCatalogSlug(entry),
  });
  // An unknown/deleted vehicle id in the cookie counts as no selection.
  const selectedVehicleEntry = expandVehicleSearchOptions(vehicleOptions).find(
    (entry) => String(entry.id) === selectedVehicleCatalogId,
  );
  const garageFitVehicles = [
    ...new Map(garage.map((vehicle) => [vehicle.vehicleCatalog.id, toFitVehicle(vehicle.vehicleCatalog)])).values(),
  ];


  const pathname = `/${product.category.slug}/${itemSlug}`;
  const canonicalUrl = getAlternateLanguages(pathname)[locale];

  const images = product.variants
    .flatMap((variant) => variant.images.map((image) => resolveMediaUrl(image.imageUrl)))
    .filter((url): url is string => Boolean(url));

  // Shipping + returns, from the same Settings the page's delivery block
  // shows — only for products bought online (deliveryInfo is fetched then).
  const shippingDetails =
    deliveryInfo && deliveryInfo.methods.courier
      ? [
          {
            "@type": "OfferShippingDetails",
            shippingRate: { "@type": "MonetaryAmount", value: deliveryInfo.tbilisi.price, currency: "GEL" },
            shippingDestination: { "@type": "DefinedRegion", addressCountry: "GE", addressRegion: "GE-TB" },
          },
          {
            "@type": "OfferShippingDetails",
            shippingRate: { "@type": "MonetaryAmount", value: deliveryInfo.regions.price, currency: "GEL" },
            shippingDestination: { "@type": "DefinedRegion", addressCountry: "GE" },
          },
        ]
      : undefined;
  const returnPolicy =
    deliveryInfo && deliveryInfo.returnPeriodDays > 0
      ? {
          "@type": "MerchantReturnPolicy",
          applicableCountry: "GE",
          returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
          merchantReturnDays: deliveryInfo.returnPeriodDays,
        }
      : undefined;
  const variantAvailability = (stock: number) =>
    stock <= 0
      ? "https://schema.org/OutOfStock"
      : purchasableOnline
        ? "https://schema.org/InStock"
        : "https://schema.org/InStoreOnly";

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name[locale],
    // One sku for a single-variant product; per-variant skus go on each
    // variant's Offer below.
    sku: product.variants.length === 1 ? (product.variants[0].sku ?? undefined) : undefined,
    image: images.length > 0 ? images : undefined,
    description: (() => {
      const raw =
        locale === "en" ? product.descriptionEn : locale === "ru" ? product.descriptionRu : product.descriptionKa;
      return raw ? stripHtml(raw) : undefined;
    })(),
    brand: product.productBrand ? { "@type": "Brand", name: product.productBrand.name } : undefined,
    // One Offer per variant (its own sku, price, stock, condition), each with
    // the shop's shipping and return terms.
    offers:
      product.variants.length > 0
        ? product.variants.map((variant) => ({
            "@type": "Offer",
            sku: variant.sku ?? undefined,
            priceCurrency: "GEL",
            price: variant.activeDiscount?.discountPrice ?? variant.price,
            availability: variantAvailability(variant.stockQuantity),
            itemCondition: schemaItemCondition(variant.condition?.key),
            url: canonicalUrl,
            shippingDetails,
            hasMerchantReturnPolicy: returnPolicy,
          }))
        : undefined,
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: tNav("home"),
        item: getAlternateLanguages("/")[locale],
      },
      ...breadcrumbChain.map((ancestor, index) => ({
        "@type": "ListItem",
        position: index + 2,
        name: ancestor.name[locale],
        item: getAlternateLanguages(`/${ancestor.slug}`)[locale],
      })),
      {
        "@type": "ListItem",
        position: breadcrumbChain.length + 2,
        name: product.name[locale],
        item: canonicalUrl,
      },
    ],
  };

  return (
    <>
      <JsonLd data={productJsonLd} />
      <JsonLd data={breadcrumbJsonLd} />
      <ProductDetailPage
        // Descriptions and SEO meta (all three languages) aren't needed by
        // the client component — dropped from what's serialized; the
        // current description is passed sanitized below.
        product={{
          ...product,
          descriptionKa: null,
          descriptionEn: null,
          descriptionRu: null,
          metaTitleKa: null,
          metaTitleEn: null,
          metaTitleRu: null,
          metaDescriptionKa: null,
          metaDescriptionEn: null,
          metaDescriptionRu: null,
        }}
        breadcrumbChain={breadcrumbChain}
        purchasableOnline={purchasableOnline}
        vehicleFitmentEnabled={vehicleFitmentEnabled}
        onlinePurchaseBlockedCategoryIds={[...onlinePurchaseBlockedCategoryIds]}
        companionRecommendations={
          <Suspense fallback={null}>
            <CompanionRecommendations
              productId={product.id}
              vehicleCatalogId={selectedVehicleCatalogId}
              bundleProductIds={
                // Mirrors ProductDetailPage/BuyTogether: the bundle is hidden
                // for a non-purchasable product and drops non-purchasable
                // companions.
                purchasableOnline
                  ? product.buyTogether
                      .filter((item) => !onlinePurchaseBlockedCategoryIds.has(item.category.id))
                      .map((item) => item.id)
                  : []
              }
            />
          </Suspense>
        }
        similarRecommendations={
          <Suspense fallback={null}>
            <SimilarProductsSection productId={product.id} vehicleCatalogId={selectedVehicleCatalogId} />
          </Suspense>
        }
        descriptionHtml={localizedHtml(
          locale === "en" ? product.descriptionEn : locale === "ru" ? product.descriptionRu : product.descriptionKa,
        )}
        fitBadge={
          showFitBadge ? (
            <VehicleFitBadge
              productId={product.id}
              selectedVehicle={selectedVehicleEntry ? toFitVehicle(selectedVehicleEntry) : null}
              garageVehicles={garageFitVehicles}
            />
          ) : null
        }
        deliveryInfo={deliveryInfo ? <DeliveryInfoBlock info={deliveryInfo} pickupAddress={pickupAddress} /> : null}
      />
    </>
  );
}
