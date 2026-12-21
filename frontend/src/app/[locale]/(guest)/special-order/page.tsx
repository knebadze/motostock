import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { SpecialOrderForm } from "@/components/special-order/SpecialOrderForm";

// The banner photo: put it in public/special-order/ and set the path here,
// e.g. "/special-order/hero.jpg" (wide, ~1920×700). Empty = no photo yet.
const SPECIAL_ORDER_HERO_IMAGE = "";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "SpecialOrder" });
  const title = t("metaTitle", { siteName: siteConfig.name });
  const description = t("metaDescription", { siteName: siteConfig.name });
  const pathname = "/special-order";
  return {
    title,
    description,
    alternates: { canonical: buildCanonicalUrl(pathname, locale), languages: getAlternateLanguages(pathname) },
    ...(await buildSocialMetadata({ locale, title, description, pathname })),
  };
}

const stepIcons = [
  // 1. tell us the details
  <svg key="chat" aria-hidden="true" viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <path d="M4 5h16v11H9l-5 4V5Z" strokeLinejoin="round" />
    <path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01" strokeLinecap="round" strokeWidth={2.6} />
  </svg>,
  // 2. we confirm price and timing
  <svg key="calendar" aria-hidden="true" viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <rect x="3.5" y="5" width="17" height="15" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
    <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" strokeLinecap="round" strokeWidth={2.6} />
  </svg>,
  // 3. confirm the order
  <svg key="check" aria-hidden="true" viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.8 2.8L16.5 9.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>,
];

// "გამოწერის სერვისი": the shop orders in what it doesn't stock. How it
// works in three steps, and the request form (lands in the admin's requests
// inbox).
export default async function SpecialOrderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "SpecialOrder" });
  const steps = [t("step1"), t("step2"), t("step3")];

  return (
    <>
      <PageHero
        title={t("heroTitle")}
        subtitle={t("heroSubtitle")}
        imageUrl={SPECIAL_ORDER_HERO_IMAGE}
        align="start"
        breadcrumb={
          <Breadcrumb
            chain={[]}
            currentLabel={t("heroTitle")}
            variant={SPECIAL_ORDER_HERO_IMAGE ? "dark" : "light"}
            align="start"
          />
        }
      />

      <div className="mx-auto grid max-w-site grid-cols-1 gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-2 lg:gap-16 lg:px-8">
        <section>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("howHeading")}</h2>
          <ol className="mt-8 flex flex-col">
            {steps.map((step, index) => (
              <li key={index} className="flex gap-5">
                {/* Number + the connecting line down to the next step. */}
                <div className="flex flex-col items-center">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
                    {index + 1}
                  </span>
                  {index < steps.length - 1 && <span aria-hidden="true" className="my-2 w-px flex-1 bg-border" />}
                </div>
                <div className={`flex items-center gap-4 ${index < steps.length - 1 ? "pb-8" : ""}`}>
                  <span className="text-foreground">{stepIcons[index]}</span>
                  <p className="text-base font-semibold sm:text-lg">{step}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-border bg-muted/50 p-5 sm:p-8">
          <h2 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{t("formHeading")}</h2>
          <SpecialOrderForm />
        </section>
      </div>
    </>
  );
}
