import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { getPublicSpecialOrderItemsFromServer } from "@/lib/api/server";
import { resolveMediaUrl } from "@/lib/api/client";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { SpecialOrderForm } from "@/components/special-order/SpecialOrderForm";

// The banner photo: put it in public/special-order/ and set the path here,
// e.g. "/special-order/hero.jpg" (wide, ~1920×700). Empty = no photo yet.
const SPECIAL_ORDER_HERO_IMAGE = "";

type Locale = "ka" | "en" | "ru";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "SpecialOrder" });
  const title = t("metaTitle", { siteName: siteConfig.name });
  const description = t("metaDescription", { siteName: siteConfig.name });
  const pathname = "/special-order";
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
  className: "size-8",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
} as const;

const stepIcons = [
  // 1. send the request (link / photo)
  <svg key="send" {...iconProps}>
    <path d="M4 5h16v11H9l-5 4V5Z" strokeLinejoin="round" />
    <path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01" strokeLinecap="round" strokeWidth={2.6} />
  </svg>,
  // 2. we confirm price and timing
  <svg key="price" {...iconProps}>
    <rect x="3.5" y="5" width="17" height="15" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
    <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" strokeLinecap="round" strokeWidth={2.6} />
  </svg>,
  // 3. confirm the order
  <svg key="confirm" {...iconProps}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.8 2.8L16.5 9.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>,
  // 4. receive the product
  <svg key="receive" {...iconProps}>
    <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z" strokeLinejoin="round" />
    <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" strokeLinejoin="round" />
  </svg>,
];

const termIcons = {
  delivery: (
    <svg {...iconProps}>
      <path d="M2.5 6h11v10h-11zM13.5 9.5h4l3 3.5V16h-7" strokeLinejoin="round" />
      <circle cx="6.5" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </svg>
  ),
  payment: (
    <svg {...iconProps}>
      <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
      <path d="M2.5 10h19M6.5 15h4" strokeLinecap="round" />
    </svg>
  ),
};

const FAQ_COUNT = 4;

// "გამოწერის სერვისი": the shop orders in what it doesn't stock. Cover
// banner, what the service is, what can be ordered (admin-managed list —
// /admin/special-order-items, hidden while empty), the steps, delivery and
// payment terms, FAQ and the request form (lands in the admin's requests
// inbox).
export default async function SpecialOrderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const localeKey = locale as Locale;
  const [t, items] = await Promise.all([
    getTranslations({ locale, namespace: "SpecialOrder" }),
    getPublicSpecialOrderItemsFromServer(),
  ]);
  const steps = [1, 2, 3, 4].map((number) => ({
    title: t(`step${number}Title`),
    text: t(`step${number}Text`),
  }));
  const faqs = Array.from({ length: FAQ_COUNT }, (_, index) => ({
    question: t(`faq${index + 1}Q`),
    answer: t(`faq${index + 1}A`),
  }));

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

      <div className="mx-auto flex max-w-site flex-col gap-14 px-4 py-10 sm:gap-20 sm:px-6 sm:py-14 lg:px-8">
        {/* What the service is */}
        <section className="flex max-w-3xl flex-col items-start gap-4">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("aboutHeading")}</h2>
          <p className="text-base leading-7 text-muted-foreground">{t("about1")}</p>
          <p className="text-base leading-7 text-muted-foreground">{t("about2")}</p>
          <a
            href="#request-form"
            className="mt-2 inline-flex min-h-11 items-center rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("heroCta")}
          </a>
        </section>

        {/* What can be ordered — admin-managed */}
        {items.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("itemsHeading")}</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => {
                const imageUrl = resolveMediaUrl(item.imageUrl);
                return (
                  <li key={item.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {imageUrl && <Image src={imageUrl} alt="" fill sizes="56px" className="object-cover" />}
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <p className="text-sm font-semibold">{item.name[localeKey] || item.name.ka}</p>
                      {item.description && (
                        <p className="text-xs text-muted-foreground">
                          {item.description[localeKey] || item.description.ka}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* How it works */}
        <section>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("stepsHeading")}</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={index} className="relative flex flex-col gap-3 rounded-2xl border border-border bg-muted/50 p-5">
                <div className="flex items-center justify-between">
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary-text">
                    {stepIcons[index]}
                  </span>
                  <span aria-hidden="true" className="text-4xl font-extrabold text-muted-foreground/30">
                    {index + 1}
                  </span>
                </div>
                <p className="text-base font-semibold sm:text-lg">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Delivery and payment */}
        <section>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("termsHeading")}</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {(
              [
                ["delivery", t("deliveryTitle"), t("deliveryText")],
                ["payment", t("paymentTitle"), t("paymentText")],
              ] as const
            ).map(([key, title, text]) => (
              <div key={key} className="flex gap-4 rounded-2xl border border-border p-5">
                <span className="shrink-0 text-foreground">{termIcons[key]}</span>
                <div className="flex flex-col gap-1.5">
                  <p className="font-semibold">{title}</p>
                  <p className="text-sm leading-6 text-muted-foreground">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-16">
          {/* FAQ */}
          <section>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("faqHeading")}</h2>
            <div className="mt-6 flex flex-col gap-3">
              {faqs.map((faq, index) => (
                <details
                  key={index}
                  className="group rounded-xl border border-border bg-card p-4 open:pb-5 [&_summary::-webkit-details-marker]:hidden"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-foreground">
                    {faq.question}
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
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>

          {/* Request form */}
          <section
            id="request-form"
            className="scroll-mt-28 rounded-2xl border border-border bg-muted/50 p-5 sm:p-8 lg:scroll-mt-44"
          >
            <h2 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{t("formHeading")}</h2>
            <SpecialOrderForm />
          </section>
        </div>
      </div>
    </>
  );
}
