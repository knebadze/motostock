import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { CookiePreferences } from "@/components/shared/CookiePreferences";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { buildSocialMetadata } from "@/lib/share-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("cookiesTitle", { siteName: siteConfig.name });
  const description = t("cookiesDescription", { siteName: siteConfig.name });
  const pathname = "/cookies";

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

// Cookie names as the backend/frontend actually set them (backend lib/jwt.ts,
// guest-identity middleware, OAuth controller; frontend guest-garage.ts,
// vehicle-selection.ts; next-intl's locale cookie; GA's own).
const NECESSARY_COOKIES = [
  { name: "motostock_token", key: "session" },
  { name: "motostock_guest_id", key: "guest" },
  { name: "oauth_state, oauth_redirect", key: "oauth" },
  { name: "motostock_selected_vehicle_id, motostock_guest_garage", key: "vehicle" },
  { name: "NEXT_LOCALE", key: "locale" },
] as const;
const ANALYTICS_COOKIES = [{ name: "_ga, _ga_*", key: "ga" }] as const;

export default function CookiesPage() {
  const t = useTranslations("CookiePolicy");

  const table = (rows: readonly { name: string; key: string }[]) => (
    <div className="mt-3 overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-semibold">{t("colName")}</th>
            <th className="px-4 py-2 font-semibold">{t("colPurpose")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="px-4 py-2 font-mono text-xs break-all">{row.name}</td>
              <td className="px-4 py-2 text-muted-foreground">{t(`cookies.${row.key}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>
      <p className="mt-4 leading-7 text-muted-foreground">{t("intro")}</p>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">{t("settingsHeading")}</h2>
        <CookiePreferences />
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{t("necessaryTitle")}</h2>
        {table(NECESSARY_COOKIES)}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">{t("analyticsTitle")}</h2>
        {table(ANALYTICS_COOKIES)}
      </section>

      <p className="mt-10 text-sm text-muted-foreground">
        {t("browserNote")}{" "}
        <Link href="/privacy" className="font-medium text-primary-text hover:underline">
          {t("privacyLink")}
        </Link>
      </p>
    </div>
  );
}
