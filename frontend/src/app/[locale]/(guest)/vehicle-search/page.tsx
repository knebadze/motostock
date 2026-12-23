import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { VehicleSearchBar } from "@/components/garage/VehicleSearchBar";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { siteConfig } from "@/config/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "GarageHub" });
  const title = t("searchTitle");
  const description = t("searchSubtitle");
  return {
    title,
    description,
    alternates: {
      canonical: buildCanonicalUrl("/vehicle-search", locale as "ka" | "en" | "ru"),
      languages: getAlternateLanguages("/vehicle-search"),
    },
    // og/twitter (shop logo as the preview image) like every other public page.
    ...(await buildSocialMetadata({
      locale,
      title: `${title} — ${siteConfig.name}`,
      description,
      pathname: "/vehicle-search",
    })),
  };
}

// "ერთჯერადი ძიება": find parts for any vehicle without adding it to the
// garage (or signing up) — results are the vehicle's compatible-products
// page, which offers saving it to the garage from there.
export default async function VehicleSearchPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "GarageHub" });
  return (
    <div className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight">{t("searchTitle")}</h1>
      <p className="mt-2 text-muted-foreground">{t("searchSubtitle")}</p>
      <div className="mt-6">
        <VehicleSearchBar />
      </div>
    </div>
  );
}
