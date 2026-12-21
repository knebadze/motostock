import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { getCategoriesFromServer, getCompanyInfoFromServer } from "@/lib/api/server";
import { VEHICLE_ROOT_CATEGORY_SLUG } from "@/lib/categories-tree";
import { telHref } from "@/lib/format";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { TowTruckForm } from "@/components/tow-truck/TowTruckForm";

type Locale = "ka" | "en" | "ru";

// The banner photo: put it in public/tow-truck/ and set the path here,
// e.g. "/tow-truck/hero.jpg" (wide, ~1920×700). Empty = no photo yet.
const TOW_TRUCK_HERO_IMAGE = "";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "TowTruck" });
  const title = t("metaTitle", { siteName: siteConfig.name });
  const description = t("metaDescription", { siteName: siteConfig.name });
  const pathname = "/tow-truck";
  return {
    title,
    description,
    alternates: { canonical: buildCanonicalUrl(pathname, locale), languages: getAlternateLanguages(pathname) },
    ...(await buildSocialMetadata({ locale, title, description, pathname })),
  };
}

const iconClassName = "size-10 shrink-0 text-foreground";
const conditionIcons = [
  // 1. route
  <svg key="map" aria-hidden="true" viewBox="0 0 24 24" className={iconClassName} fill="none" stroke="currentColor" strokeWidth={1.6}>
    <path d="m3 7 5-2 8 3 5-2v12l-5 2-8-3-5 2V7Z" strokeLinejoin="round" />
    <path d="M8 5v13M16 8v13" />
  </svg>,
  // 2. vehicle type
  <svg key="bike" aria-hidden="true" viewBox="0 0 24 24" className={iconClassName} fill="none" stroke="currentColor" strokeWidth={1.6}>
    <circle cx="5.5" cy="16.5" r="3.5" />
    <circle cx="18.5" cy="16.5" r="3.5" />
    <path d="M5.5 16.5 9 10h5l4.5 6.5M14 10l-1.5-3H10M15 7h2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>,
  // 3. price & time by phone
  <svg key="clock" aria-hidden="true" viewBox="0 0 24 24" className={iconClassName} fill="none" stroke="currentColor" strokeWidth={1.6}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" strokeLinecap="round" />
  </svg>,
];

// "ევაკუატორი": a call button (the company's phone, from the admin's company
// info), how a call-out works, and the route form (lands in the admin's
// requests inbox).
export default async function TowTruckPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, companyInfo, categories] = await Promise.all([
    getTranslations({ locale, namespace: "TowTruck" }),
    getCompanyInfoFromServer(),
    getCategoriesFromServer(),
  ]);
  const conditions = [t("condition1"), t("condition2"), t("condition3")];

  // Vehicle types for the form: the transport root's own subcategories.
  const transportRoot = categories.find((category) => category.slug === VEHICLE_ROOT_CATEGORY_SLUG);
  const vehicleTypes = transportRoot
    ? categories
        .filter((category) => category.parentId === transportRoot.id)
        .map((category) => ({ id: category.id, name: category.name[locale as Locale] }))
    : [];

  const phone = companyInfo.phone;

  return (
    <>
      <PageHero
        title={t("heroTitle")}
        imageUrl={TOW_TRUCK_HERO_IMAGE}
        align="start"
        actions={
          phone ? (
            <a
              href={telHref(phone)}
              className="inline-flex min-h-12 items-center gap-3 rounded-full bg-primary px-6 py-3 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover sm:text-xl"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2}>
                <path
                  d="M5 4h3.5l1.7 4.3-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L20 15.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z"
                  strokeLinejoin="round"
                />
              </svg>
              <span>
                {t("call")} <span className="whitespace-nowrap">{phone}</span>
              </span>
            </a>
          ) : undefined
        }
        breadcrumb={
          <Breadcrumb
            chain={[]}
            currentLabel={t("heroTitle")}
            variant={TOW_TRUCK_HERO_IMAGE ? "dark" : "light"}
            align="start"
          />
        }
      />

      <div className="mx-auto grid max-w-site grid-cols-1 gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-2 lg:gap-16 lg:px-8">
        <section>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("conditionsHeading")}</h2>
          <ul className="mt-8 flex flex-col gap-8">
            {conditions.map((condition, index) => (
              <li key={index} className="flex items-center gap-5">
                {conditionIcons[index]}
                <p className="text-base font-semibold sm:text-lg">{condition}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-border bg-muted/50 p-5 sm:p-8">
          <h2 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{t("formHeading")}</h2>
          <TowTruckForm vehicleTypes={vehicleTypes} />
        </section>
      </div>
    </>
  );
}
