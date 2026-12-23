import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { getCategoriesFromServer, getCompanyInfoFromServer } from "@/lib/api/server";
import type { WeekDay } from "@/lib/api/company-info";
import { VEHICLE_ROOT_CATEGORY_SLUG } from "@/lib/categories-tree";
import { groupWorkingHours } from "@/lib/working-hours";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { TowTruckForm } from "@/components/tow-truck/TowTruckForm";
import { TowTruckCallButton } from "@/components/tow-truck/TowTruckCallButton";

type Locale = "ka" | "en" | "ru";

// The banner photo: put it in public/tow-truck/ and set the path here,
// e.g. "/tow-truck/hero.jpg" (wide, ~1920×700). Empty = no photo yet.
const TOW_TRUCK_HERO_IMAGE = "";

// Footer namespace's short day names (shared with the footer's hours list).
const WEEK_DAY_SHORT_KEYS: Record<WeekDay, string> = {
  MONDAY: "mondayShort",
  TUESDAY: "tuesdayShort",
  WEDNESDAY: "wednesdayShort",
  THURSDAY: "thursdayShort",
  FRIDAY: "fridayShort",
  SATURDAY: "saturdayShort",
  SUNDAY: "sundayShort",
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "TowTruck" });
  const title = t("metaTitle", { siteName: siteConfig.name });
  const description = t("metaDescription", { siteName: siteConfig.name });
  const pathname = "/tow-truck";
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: buildCanonicalUrl(pathname, locale), languages: getAlternateLanguages(pathname) },
    ...(await buildSocialMetadata({ locale, title, description, pathname })),
  };
}

const iconProps = {
  "aria-hidden": true,
  viewBox: "0 0 24 24",
  className: "size-8 shrink-0 text-foreground",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
} as const;

const icons = {
  area: (
    <svg {...iconProps}>
      <path d="m3 7 5-2 8 3 5-2v12l-5 2-8-3-5 2V7Z" strokeLinejoin="round" />
      <path d="M8 5v13M16 8v13" />
    </svg>
  ),
  hours: (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" strokeLinecap="round" />
    </svg>
  ),
  price: (
    <svg {...iconProps}>
      <path d="M3.5 12.5 11.5 4.5H19.5V12.5L11.5 20.5Z" strokeLinejoin="round" />
      <circle cx="15.5" cy="8.5" r="1.3" />
    </svg>
  ),
};

// "ევაკუატორი" — built for getting help fast: a big call button in the
// banner (the company phone from the admin's company info) that also stays
// on screen on phones as a sticky bottom bar, the request form right next to
// the description, then what we carry (the transport root's subcategories),
// area, hours (company working hours) and how the price is set. Requests land
// in the admin's requests inbox.
export default async function TowTruckPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, tFooter, companyInfo, categories] = await Promise.all([
    getTranslations({ locale, namespace: "TowTruck" }),
    getTranslations({ locale, namespace: "Footer" }),
    getCompanyInfoFromServer(),
    getCategoriesFromServer(),
  ]);

  // Vehicle types: the transport root's own subcategories.
  const transportRoot = categories.find((category) => category.slug === VEHICLE_ROOT_CATEGORY_SLUG);
  const vehicleTypes = transportRoot
    ? categories
        .filter((category) => category.parentId === transportRoot.id)
        .map((category) => ({ id: category.id, name: category.name[locale as Locale] || category.name.ka }))
    : [];

  const phone = companyInfo.phone;
  const hoursGroups = groupWorkingHours(companyInfo.workingHours);

  return (
    <>
      <PageHero
        title={t("heroTitle")}
        subtitle={t("heroSubtitle")}
        imageUrl={TOW_TRUCK_HERO_IMAGE}
        align="start"
        actions={phone ? <TowTruckCallButton phone={phone} label={t("call")} /> : undefined}
        breadcrumb={
          <Breadcrumb
            chain={[]}
            currentLabel={t("heroTitle")}
            variant={TOW_TRUCK_HERO_IMAGE ? "dark" : "light"}
            align="start"
          />
        }
      />

      <div className="mx-auto flex max-w-site flex-col gap-12 px-4 py-10 sm:gap-16 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="flex flex-col gap-10">
            {/* About */}
            <section className="flex flex-col gap-4">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("aboutHeading")}</h2>
              <p className="text-base leading-7 text-muted-foreground">{t("about1")}</p>
              <p className="text-base leading-7 text-muted-foreground">{t("about2")}</p>
            </section>

            {/* What we carry */}
            {vehicleTypes.length > 0 && (
              <section>
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{t("typesHeading")}</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {vehicleTypes.map((type) => (
                    <li
                      key={type.id}
                      className="rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold"
                    >
                      {type.name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Request form */}
          <section className="rounded-2xl border border-border bg-muted/50 p-5 sm:p-8">
            <h2 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{t("formHeading")}</h2>
            <TowTruckForm vehicleTypes={vehicleTypes} />
          </section>
        </div>

        {/* Area, hours, price */}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="flex gap-4 rounded-2xl border border-border p-5">
            {icons.area}
            <div className="flex flex-col gap-1.5">
              <h2 className="font-semibold">{t("areaTitle")}</h2>
              <p className="text-sm leading-6 text-muted-foreground">{t("areaText")}</p>
            </div>
          </div>
          {hoursGroups.length > 0 && (
            <div className="flex gap-4 rounded-2xl border border-border p-5">
              {icons.hours}
              <div className="flex flex-1 flex-col gap-1.5">
                <h2 className="font-semibold">{t("hoursTitle")}</h2>
                <dl className="flex flex-col gap-1 text-sm">
                  {hoursGroups.map((group) => (
                    <div key={`${group.firstDay}-${group.lastDay}`} className="flex justify-between gap-4">
                      <dt className="text-foreground">
                        {tFooter(WEEK_DAY_SHORT_KEYS[group.firstDay])}
                        {group.firstDay !== group.lastDay && `–${tFooter(WEEK_DAY_SHORT_KEYS[group.lastDay])}`}
                      </dt>
                      <dd className="text-muted-foreground">
                        {group.isClosed ? t("hoursClosed") : `${group.openTime}–${group.closeTime}`}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          )}
          <div className="flex gap-4 rounded-2xl border border-border p-5">
            {icons.price}
            <div className="flex flex-col gap-1.5">
              <h2 className="font-semibold">{t("priceTitle")}</h2>
              <p className="text-sm leading-6 text-muted-foreground">{t("priceText")}</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
