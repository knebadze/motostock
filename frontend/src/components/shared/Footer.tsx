import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { siteConfig } from "@/config/site";
import { Logo } from "@/components/shared/Logo";
import { NewsletterSignupForm } from "@/components/shared/NewsletterSignupForm";
import {
  getCategoriesFromServer,
  getCompanyInfoFromServer,
  getPublicServiceTypesFromServer,
  getVacancyListFromServer,
} from "@/lib/api/server";
import { facebookIcon, instagramIcon, locationIcon, tiktokIcon, youtubeIcon } from "@/components/shared/social-icons";
import { groupWorkingHours } from "@/lib/working-hours";
import { localizedLookupName } from "@/lib/api/lookups";
import { telHref } from "@/lib/format";
import type { CompanyInfo, WeekDay } from "@/lib/api/company-info";
import type { Category } from "@/lib/api/categories";
import type { PublicServiceType } from "@/lib/api/service-types";

type Locale = "ka" | "en" | "ru";

const WEEK_DAY_SHORT_KEYS: Record<WeekDay, string> = {
  MONDAY: "mondayShort",
  TUESDAY: "tuesdayShort",
  WEDNESDAY: "wednesdayShort",
  THURSDAY: "thursdayShort",
  FRIDAY: "fridayShort",
  SATURDAY: "saturdayShort",
  SUNDAY: "sundayShort",
};

// How many service types the "services" column lists under the workshop
// link (the rest are on the workshop page).
const FOOTER_SERVICE_TYPES = 4;

const headingClass = "text-base font-bold text-foreground";
const linkClass = "w-fit text-sm text-muted-foreground transition-colors hover:text-primary-text";

const arrowIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-4 shrink-0"
    aria-hidden
  >
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const phoneIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-5 shrink-0"
    aria-hidden
  >
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .3 2 .7 2.9a2 2 0 0 1-.4 2.1L8 10a16 16 0 0 0 6 6l1.3-1.4a2 2 0 0 1 2.1-.4c.9.4 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" />
  </svg>
);

const mailIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-5 shrink-0"
    aria-hidden
  >
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m2 7 8.9 6.2a2 2 0 0 0 2.2 0L22 7" />
  </svg>
);

// Card brands accepted online (OrderPaymentMethod CARD) — plain wordmark
// badges, no external assets.
const paymentBadges = (
  <div className="flex items-center gap-2" aria-hidden>
    <span className="flex h-8 w-12 items-center justify-center rounded-md border border-border bg-white text-[13px] font-black italic tracking-tight text-[#1a1f71]">
      VISA
    </span>
    <span className="flex h-8 w-12 items-center justify-center rounded-md border border-border bg-white">
      <span className="size-4 rounded-full bg-[#eb001b]" />
      <span className="-ml-1.5 size-4 rounded-full bg-[#f79e1b] mix-blend-multiply" />
    </span>
  </div>
);

export async function Footer() {
  const [companyInfo, categories, serviceTypes, vacancies] = await Promise.all([
    getCompanyInfoFromServer(),
    getCategoriesFromServer(),
    getPublicServiceTypesFromServer(),
    getVacancyListFromServer(),
  ]);
  const topLevelCategories = categories
    .filter((category) => category.parentId === null)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <FooterView
      companyInfo={companyInfo}
      categories={topLevelCategories}
      serviceTypes={serviceTypes.slice(0, FOOTER_SERVICE_TYPES)}
      vacancyCount={vacancies.length}
    />
  );
}

// Split out so useTranslations (a hook) isn't called inside the async
// Footer above — react-hooks' rules-of-hooks lint rejects hooks in async
// functions even though next-intl's useTranslations works fine in Server
// Components at runtime.
//
// Three bands: newsletter strip (muted) / main columns (card: brand + about
// & vacancies, catalog, services, customer info, contact & hours) / bottom
// bar (copyright, legal links, accepted cards). Theme tokens throughout, so
// light and dark each follow the site's own palette.
function FooterView({
  companyInfo,
  categories,
  serviceTypes,
  vacancyCount,
}: {
  companyInfo: CompanyInfo;
  categories: Category[];
  serviceTypes: PublicServiceType[];
  vacancyCount: number;
}) {
  const locale = useLocale() as Locale;
  const t = useTranslations("Footer");
  const tHeader = useTranslations("Header");
  const year = new Date().getFullYear();

  const cityName = companyInfo.city ? localizedLookupName(companyInfo.city, locale) : null;
  const address = [cityName, companyInfo.street].filter(Boolean).join(", ");
  const socialLinks = [
    { href: companyInfo.facebookUrl, icon: facebookIcon, label: "Facebook" },
    { href: companyInfo.instagramUrl, icon: instagramIcon, label: "Instagram" },
    { href: companyInfo.youtubeUrl, icon: youtubeIcon, label: "YouTube" },
    { href: companyInfo.tiktokUrl, icon: tiktokIcon, label: "TikTok" },
  ].filter((social): social is { href: string; icon: typeof facebookIcon; label: string } => Boolean(social.href));
  const workingHoursGroups = groupWorkingHours(companyInfo.workingHours);
  const hasMapLocation = companyInfo.latitude != null && companyInfo.longitude != null;

  const customerLinks = [
    { href: "/faq", label: t("faqTitle") },
    { href: "/shipping", label: t("shippingTitle") },
    { href: "/account", label: tHeader("myAccount") },
    { href: "/contact", label: t("contactTitle") },
  ];
  const legalLinks = [
    { href: "/terms", label: t("termsTitle") },
    { href: "/privacy", label: t("privacyTitle") },
  ];

  return (
    <footer>
      {/* Newsletter strip */}
      <div className="border-t border-border bg-muted/60">
        <div className="mx-auto grid max-w-site items-center gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_minmax(0,36rem)] lg:gap-12 lg:px-8">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{t("newsletterHeading")}</h2>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">{t("newsletterText")}</p>
          </div>
          <div className="flex flex-col gap-2">
            <NewsletterSignupForm />
            <p className="text-xs text-muted-foreground lg:text-right">
              {t("newsletterConsent")}{" "}
              <Link href="/privacy" className="underline underline-offset-2 transition-colors hover:text-primary-text">
                {t("privacyTitle")}
              </Link>
            </p>
          </div>
        </div>
      </div>

      {/* Main columns */}
      <div className="border-t border-border bg-card">
        <div className="mx-auto grid max-w-site grid-cols-1 gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.1fr_1fr_1fr_1.1fr_1.4fr] lg:gap-8 lg:px-8">
          {/* Brand: logo, about & vacancies, social */}
          <div className="flex flex-col gap-6">
            <Logo className="h-11 w-auto" padding="px-5 py-1.5" />
            <nav className="flex flex-col">
              <Link
                href="/about"
                className="flex items-center justify-between gap-3 border-b border-border py-3.5 text-base font-bold text-foreground transition-colors hover:text-primary-text [&>svg]:text-primary-text"
              >
                {t("aboutUs")}
                {arrowIcon}
              </Link>
              <Link
                href="/vacancies"
                className="flex items-center justify-between gap-3 border-b border-border py-3.5 text-base font-bold text-foreground transition-colors hover:text-primary-text [&>svg]:text-primary-text"
              >
                <span className="flex items-center gap-2">
                  {t("vacanciesTitle")}
                  {vacancyCount > 0 && (
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {vacancyCount}
                    </span>
                  )}
                </span>
                {arrowIcon}
              </Link>
            </nav>
            {socialLinks.length > 0 && (
              <div className="flex gap-2">
                {socialLinks.map((social) => (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    className="flex size-10 items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-primary hover:text-primary-foreground [&>svg]:size-5"
                  >
                    {social.icon}
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Catalog */}
          <nav aria-label={t("catalogTitle")} className="flex flex-col gap-3">
            <h3 className={headingClass}>{t("catalogTitle")}</h3>
            {categories.map((category) => (
              <Link key={category.id} href={`/${category.slug}`} className={linkClass}>
                {category.name[locale]}
              </Link>
            ))}
            <Link
              href="/catalog"
              className="mt-1 inline-flex w-fit items-center gap-2 text-sm font-bold text-primary-text transition-colors hover:underline"
            >
              {t("fullCatalog")}
              {arrowIcon}
            </Link>
          </nav>

          {/* Services */}
          <nav aria-label={t("servicesTitle")} className="flex flex-col gap-3">
            <h3 className={headingClass}>{t("servicesTitle")}</h3>
            <Link href="/service" className={linkClass}>
              {t("serviceTitle")}
            </Link>
            {serviceTypes.map((serviceType) => (
              <Link key={serviceType.id} href="/service" className={linkClass}>
                {serviceType.name[locale]}
              </Link>
            ))}
          </nav>

          {/* For customers */}
          <nav aria-label={t("customersTitle")} className="flex flex-col gap-3">
            <h3 className={headingClass}>{t("customersTitle")}</h3>
            {customerLinks.map((item) => (
              <Link key={item.href} href={item.href} className={linkClass}>
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Contact & hours */}
          <div className="flex flex-col gap-4 sm:col-span-2 lg:col-span-1">
            <h3 className={headingClass}>{t("contactTitle")}</h3>
            {address && (
              <div className="flex gap-3 text-sm text-muted-foreground [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-primary-text">
                {locationIcon}
                <div className="flex flex-col gap-1.5">
                  <span>{address}</span>
                  <Link
                    href={hasMapLocation ? "/contact#map" : "/contact"}
                    className="inline-flex w-fit items-center gap-1 text-sm font-bold text-primary-text hover:underline"
                  >
                    {t("viewOnMap")} <span aria-hidden>↗</span>
                  </Link>
                </div>
              </div>
            )}
            {companyInfo.phone && (
              <a
                href={telHref(companyInfo.phone)}
                className="flex w-fit items-center gap-3 text-lg font-bold text-foreground transition-colors hover:text-primary-text [&>svg]:text-primary-text"
              >
                {phoneIcon}
                {companyInfo.phone}
              </a>
            )}
            {companyInfo.email && (
              <a
                href={`mailto:${companyInfo.email}`}
                className="flex w-fit min-w-0 items-center gap-3 text-sm text-muted-foreground transition-colors hover:text-primary-text [&>svg]:text-primary-text"
              >
                {mailIcon}
                <span className="truncate">{companyInfo.email}</span>
              </a>
            )}
            {workingHoursGroups.length > 0 && (
              <div className="mt-1 border-t border-border pt-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">{t("hoursTitle")}</span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <span
                      className={`size-2 rounded-full ${companyInfo.isOpenNow ? "bg-success" : "bg-destructive"}`}
                      aria-hidden
                    />
                    {companyInfo.isOpenNow ? t("openNow") : t("closedNow")}
                  </span>
                </div>
                <dl className="mt-3 flex flex-col gap-2 text-sm">
                  {workingHoursGroups.map((group) => (
                    <div key={`${group.firstDay}-${group.lastDay}`} className="flex justify-between gap-4">
                      <dt className="font-semibold text-foreground">
                        {t(WEEK_DAY_SHORT_KEYS[group.firstDay])}
                        {group.firstDay !== group.lastDay && `–${t(WEEK_DAY_SHORT_KEYS[group.lastDay])}`}
                      </dt>
                      <dd className="text-muted-foreground">
                        {group.isClosed ? t("hoursClosed") : `${group.openTime}–${group.closeTime}`}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-site flex-col items-center gap-4 px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:flex-row lg:justify-between lg:gap-6 lg:px-8">
          <span className="order-3 text-center lg:order-1 lg:text-left">
            © {year} {siteConfig.name}. {t("rights")}
          </span>
          <nav aria-label={t("legalNavLabel")} className="order-1 flex flex-wrap justify-center lg:order-2">
            {legalLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="border-l border-border px-4 transition-colors first:border-l-0 hover:text-primary-text"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="order-2 flex items-center gap-2 lg:order-3">
            <span className="sr-only">{t("paymentMethodsLabel")}</span>
            {paymentBadges}
          </div>
        </div>
      </div>
    </footer>
  );
}
