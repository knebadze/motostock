import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  getCategoriesFromServer,
  getCompanyInfoFromServer,
  getPublicGalleryFromServer,
  getPublicServiceTypesFromServer,
} from "@/lib/api/server";
import { toCarouselImages } from "@/lib/gallery";
import { buildCanonicalUrl, getAlternateLanguages, getSiteUrl } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { localizedLookupName } from "@/lib/api/lookups";
import type { WeekDay } from "@/lib/api/company-info";
import { JsonLd } from "@/components/shared/JsonLd";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { telHref } from "@/lib/format";
import { VEHICLE_ROOT_CATEGORY_SLUG } from "@/lib/categories-tree";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { ImageCarousel } from "@/components/shared/ImageCarousel";
import { YouTubeVideoButton } from "@/components/shared/YouTubeVideoButton";
import { WorkshopBookingForm } from "@/components/service/WorkshopBookingForm";

// The banner photo: put it in public/service/ and set the path here, e.g.
// "/service/hero.jpg" (wide, ~1920×700). Empty = the banner shows without a
// photo, on the same muted background as a category without a banner.
const SERVICE_HERO_IMAGE = "";
// Optional banner video instead (muted loop), e.g. "/service/hero.mp4" —
// keep it short and small (≤ ~5 MB); the photo above is its poster.
const SERVICE_HERO_VIDEO = "";
// Optional workshop video on YouTube — the id from its link
// (youtube.com/watch?v=<id>). Empty = no video button.
const SERVICE_YOUTUBE_VIDEO_ID = "";

type Locale = "ka" | "en" | "ru";

// How many service names go into the meta description before it gets too
// long for a search snippet (~155 characters).
const DESCRIPTION_SERVICE_NAMES = 4;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const serviceTypes = await getPublicServiceTypesFromServer();
  const names = serviceTypes
    .slice(0, DESCRIPTION_SERVICE_NAMES)
    .map((serviceType) => serviceType.name[locale as Locale]);

  const title = t("serviceTitle", { siteName: siteConfig.name });
  const description =
    names.length > 0
      ? t("serviceDescription", { siteName: siteConfig.name, services: names.join(", ") })
      : t("serviceDescriptionGeneric", { siteName: siteConfig.name });
  const pathname = "/service";

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: buildCanonicalUrl(pathname, locale),
      languages: getAlternateLanguages(pathname),
    },
    ...(await buildSocialMetadata({ locale, title, description, pathname })),
  };
}

const WEEK_DAY_KEYS: Record<WeekDay, string> = {
  MONDAY: "monday",
  TUESDAY: "tuesday",
  WEDNESDAY: "wednesday",
  THURSDAY: "thursday",
  FRIDAY: "friday",
  SATURDAY: "saturday",
  SUNDAY: "sunday",
};

const wrenchIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5">
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9Z" />
  </svg>
);

const clockIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 3" />
  </svg>
);

// The workshop's own page: banner (photo or video) with "book a service",
// the services (the admin's active "სერვისების ტიპები" — each opens its
// description), vehicle types (the transport root's subcategories), gallery,
// hours and contact, and the online booking form (#booking — the header's
// "სერვისზე ჩაწერა" opens it; requests land in the admin requests inbox).
// Service JSON-LD describes the same list for search engines.
export default async function ServicePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const localeKey = locale as Locale;
  // "ჩვენი სახელოსნო" gallery: admin-managed (/admin/gallery, page "SERVICE").
  const [t, tContact, companyInfo, serviceTypes, categories, galleryRows] = await Promise.all([
    getTranslations({ locale, namespace: "Service" }),
    getTranslations({ locale, namespace: "Contact" }),
    getCompanyInfoFromServer(),
    getPublicServiceTypesFromServer(),
    getCategoriesFromServer(),
    getPublicGalleryFromServer("SERVICE"),
  ]);

  const transportRoot = categories.find((category) => category.slug === VEHICLE_ROOT_CATEGORY_SLUG);
  const vehicleTypes = transportRoot
    ? categories
        .filter((category) => category.parentId === transportRoot.id)
        .map((category) => ({ id: category.id, name: category.name[localeKey] || category.name.ka }))
    : [];
  const gallery = toCarouselImages(galleryRows, (number) => t("galleryImageAlt", { number }));

  const siteUrl = getSiteUrl();
  const businessName = companyInfo.name || siteConfig.name;
  const cityName = companyInfo.city ? localizedLookupName(companyInfo.city, locale) : null;
  const address = [cityName, companyInfo.street].filter(Boolean).join(", ");
  const openHours = companyInfo.workingHours;

  const serviceJsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: t("title"),
    serviceType: t("title"),
    url: buildCanonicalUrl("/service", locale),
    provider: {
      "@type": "LocalBusiness",
      name: businessName,
      url: siteUrl,
      ...(companyInfo.phone ? { telephone: companyInfo.phone } : {}),
      ...(companyInfo.street || cityName
        ? {
            address: {
              "@type": "PostalAddress",
              ...(companyInfo.street ? { streetAddress: companyInfo.street } : {}),
              ...(cityName ? { addressLocality: cityName } : {}),
              addressCountry: "GE",
            },
          }
        : {}),
    },
    areaServed: cityName ? { "@type": "City", name: cityName } : { "@type": "Country", name: "Georgia" },
    ...(serviceTypes.length > 0
      ? {
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: t("servicesHeading"),
            itemListElement: serviceTypes.map((serviceType) => ({
              "@type": "Offer",
              itemOffered: { "@type": "Service", name: serviceType.name[localeKey] },
            })),
          },
        }
      : {}),
  };

  return (
    <>
      <JsonLd data={serviceJsonLd} />
      <PageHero
        title={t("heroTitle")}
        subtitle={t("heroSubtitle")}
        imageUrl={SERVICE_HERO_IMAGE}
        videoUrl={SERVICE_HERO_VIDEO}
        align="start"
        actions={
          <>
            <a
              href="#booking"
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-6 py-3 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              {t("bookButton")}
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
            {companyInfo.phone && (
              <a
                href={telHref(companyInfo.phone)}
                className={`inline-flex min-h-12 items-center rounded-full border px-6 py-3 text-base font-semibold transition-colors ${
                  SERVICE_HERO_IMAGE || SERVICE_HERO_VIDEO
                    ? "border-white/70 text-white hover:bg-white/10"
                    : "border-border text-foreground hover:border-primary"
                }`}
              >
                {t("callButton")} · <span className="ml-1 whitespace-nowrap">{companyInfo.phone}</span>
              </a>
            )}
          </>
        }
        breadcrumb={
          <Breadcrumb
            chain={[]}
            currentLabel={t("heroTitle")}
            variant={SERVICE_HERO_IMAGE || SERVICE_HERO_VIDEO ? "dark" : "light"}
            align="start"
          />
        }
      />

      <div className="mx-auto flex max-w-site flex-col gap-12 px-4 py-10 sm:gap-16 sm:px-6 sm:py-14 lg:px-8">
        <p className="max-w-3xl text-base leading-7 text-muted-foreground">{t("intro")}</p>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-12">
          <div className="flex flex-col gap-10">
            {/* Services — each opens its description */}
            <section>
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-text">
                  {wrenchIcon}
                </span>
                <h2 className="text-2xl font-bold tracking-tight">{t("servicesHeading")}</h2>
              </div>
              {serviceTypes.length > 0 ? (
                <>
                  <p className="mt-2 text-sm text-muted-foreground">{t("servicesHint")}</p>
                  <div className="mt-4 flex flex-col gap-2">
                    {serviceTypes.map((serviceType) =>
                      serviceType.description ? (
                        <details
                          key={serviceType.id}
                          className="group rounded-xl border border-border bg-card px-4 py-3 [&_summary::-webkit-details-marker]:hidden"
                        >
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-foreground">
                            {serviceType.name[localeKey]}
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                            >
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </summary>
                          <p className="mt-2 text-sm leading-6 whitespace-pre-line text-muted-foreground">
                            {serviceType.description[localeKey] || serviceType.description.ka}
                          </p>
                        </details>
                      ) : (
                        <div
                          key={serviceType.id}
                          className="rounded-xl border border-border bg-card px-4 py-3 font-semibold text-foreground"
                        >
                          {serviceType.name[localeKey]}
                        </div>
                      ),
                    )}
                  </div>
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">{t("noServices")}</p>
              )}
            </section>

            {/* Vehicle types */}
            {vehicleTypes.length > 0 && (
              <section>
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{t("typesHeading")}</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {vehicleTypes.map((type) => (
                    <li key={type.id} className="rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold">
                      {type.name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Booking form */}
          <section
            id="booking"
            className="scroll-mt-32 self-start rounded-2xl border border-border bg-muted/50 p-5 sm:p-8 lg:scroll-mt-44"
          >
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{t("bookingHeading")}</h2>
            <p className="mt-1 mb-5 text-sm text-muted-foreground">{t("bookingIntro")}</p>
            <WorkshopBookingForm
              vehicleTypes={vehicleTypes}
              serviceTypes={serviceTypes.map((serviceType) => ({
                id: serviceType.id,
                name: serviceType.name[localeKey],
              }))}
            />
          </section>
        </div>

        {/* Gallery — hidden while it has no photos (and no video). */}
        {(gallery.length > 0 || SERVICE_YOUTUBE_VIDEO_ID) && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("galleryHeading")}</h2>
              {SERVICE_YOUTUBE_VIDEO_ID && (
                <YouTubeVideoButton
                  videoId={SERVICE_YOUTUBE_VIDEO_ID}
                  label={t("watchVideo")}
                  title={t("videoTitle")}
                  variant="dark"
                />
              )}
            </div>
            {gallery.length > 0 && (
              <div className="mt-6 overflow-hidden rounded-2xl">
                <ImageCarousel images={gallery} aspectClassName="aspect-video" />
              </div>
            )}
          </section>
        )}

        {/* Hours and contact */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {openHours.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-text">
                  {clockIcon}
                </span>
                <h2 className="text-lg font-semibold">{tContact("hoursLabel")}</h2>
              </div>
              <ul className="mt-4 flex flex-col gap-2 text-sm">
                {openHours.map((hour) => (
                  <li
                    key={hour.dayOfWeek}
                    className="flex items-center justify-between gap-4 border-b border-border/60 pb-2 last:border-0 last:pb-0"
                  >
                    <span className="text-foreground">{tContact(WEEK_DAY_KEYS[hour.dayOfWeek])}</span>
                    <span className={hour.isClosed ? "text-muted-foreground" : "font-medium text-foreground"}>
                      {hour.isClosed ? tContact("closed") : `${hour.openTime} – ${hour.closeTime}`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-col gap-6">
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">{t("contactHeading")}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("contactText")}</p>
              {address && <p className="mt-3 text-sm font-medium text-foreground">{address}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {companyInfo.phone && (
                  <a
                    href={telHref(companyInfo.phone)}
                    className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    {t("callButton")} · {companyInfo.phone}
                  </a>
                )}
                <Link
                  href="/contact"
                  className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-text"
                >
                  {t("contactLink")}
                </Link>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">{t("partsHeading")}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("partsText")}</p>
              <Link
                href="/garage"
                className="mt-4 inline-flex rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-text"
              >
                {t("partsLink")}
              </Link>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
