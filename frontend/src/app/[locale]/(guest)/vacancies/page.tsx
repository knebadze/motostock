import type { Metadata } from "next";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getVacancyListFromServer } from "@/lib/api/server";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import type { Vacancy } from "@/lib/api/vacancies";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("vacanciesTitle", { siteName: siteConfig.name });
  const description = t("vacanciesDescription", { siteName: siteConfig.name });
  const pathname = "/vacancies";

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

export default async function VacanciesPage() {
  const vacancies = await getVacancyListFromServer();

  return <VacanciesPageView vacancies={vacancies} />;
}

// The banner photo, e.g. "/vacancies/hero.jpg" (wide, ~1920×700). Empty = no photo yet.
const VACANCIES_HERO_IMAGE = "";

// Split out so useTranslations (a hook) isn't called inside the async
// VacanciesPage above — same async-page-then-sync-view split used by
// faq/page.tsx and terms/page.tsx.
function VacanciesPageView({ vacancies }: { vacancies: Vacancy[] }) {
  const t = useTranslations("Vacancies");
  const locale = useLocale() as "ka" | "en" | "ru";

  return (
    <>
      <PageHero
        title={t("title")}
        subtitle={t("heroSubtitle")}
        imageUrl={VACANCIES_HERO_IMAGE}
        align="start"
        breadcrumb={
          <Breadcrumb chain={[]} currentLabel={t("title")} variant={VACANCIES_HERO_IMAGE ? "dark" : "light"} align="start" />
        }
      />
    <div className="mx-auto flex max-w-site flex-col gap-12 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      {vacancies.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-6 text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {vacancies.map((vacancy) => {
            const title = vacancy.title[locale] || vacancy.title.ka;
            const description = vacancy.description[locale] || vacancy.description.ka;
            const excerpt = stripHtml(description).slice(0, 160);
            return (
              <Link
                key={vacancy.id}
                href={`/vacancies/${vacancy.slug}`}
                className="group flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary"
              >
                <p className="text-lg font-semibold text-foreground">{title}</p>
                {excerpt && <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{excerpt}</p>}
                <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-primary-text">
                  {t("viewDetails")}
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <section className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-muted/50 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h2 className="text-lg font-bold tracking-tight sm:text-xl">{t("applyHeading")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("applyText")}</p>
        </div>
        <Link
          href="/contact"
          className="inline-flex shrink-0 items-center rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          {t("applyButton")}
        </Link>
      </section>
    </div>
    </>
  );
}
