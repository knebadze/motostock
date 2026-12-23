import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  getMyGarageFromServer,
  getPublicCollectionFromServer,
  getShopCategoryFacetsFromServer,
  getShopProductsPageFromServer,
} from "@/lib/api/server";
import { resolveMediaUrl } from "@/lib/api/client";
import { ShopAllProductsPage } from "@/components/shop/ShopAllProductsPage";
import { ArtDirectedImage } from "@/components/shared/ArtDirectedImage";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { formatDate } from "@/lib/format";
import { siteConfig } from "@/config/site";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { YouTubeVideoButton } from "@/components/shared/YouTubeVideoButton";

type Locale = "ka" | "en" | "ru";
type PageParams = { locale: Locale; slug: string };

export async function generateMetadata({ params }: { params: Promise<PageParams> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const result = await getPublicCollectionFromServer(slug);
  const collection = result?.item;
  if (!collection) return {};

  const name = collection.name[locale];
  const title = `${name} — ${siteConfig.name}`;
  const description = (collection.description?.[locale] ?? name).slice(0, 200);
  const pathname = `/collections/${slug}`;
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: buildCanonicalUrl(pathname, locale),
      languages: getAlternateLanguages(pathname),
    },
    ...(await buildSocialMetadata({ locale, title, description, pathname, imageSrc: collection.imageUrl })),
  };
}

// A collection's own page: banner + name/description, then its products in
// the regular shop grid (filters, sort, pagination), fixed to its members.
// Not live (switched off, not started, or expired and not yet pruned) →
// redirect to /shop, so old links and shares still land somewhere useful;
// no such collection at all → 404.
export default async function CollectionPage({ params }: { params: Promise<PageParams> }) {
  const { locale, slug } = await params;
  const result = await getPublicCollectionFromServer(slug);
  if (!result) notFound();
  if (!result.isLive || !result.item) redirect({ href: "/shop", locale });
  const collection = result.item!;

  const [t, categories, productsPage, garageVehicles] = await Promise.all([
    getTranslations({ locale, namespace: "Collections" }),
    getShopCategoryFacetsFromServer({ collectionId: collection.id }),
    getShopProductsPageFromServer({ collectionId: collection.id }),
    getMyGarageFromServer(),
  ]);

  const imageUrl = resolveMediaUrl(collection.imageUrl);
  const mobileImageUrl = resolveMediaUrl(collection.mobileImageUrl);
  const hasImage = Boolean(imageUrl || mobileImageUrl);

  return (
    <>
      <section className="mx-auto max-w-site px-4 pt-6 sm:px-6 lg:px-8">
        <div className="mb-4">
          <Breadcrumb chain={[]} currentLabel={collection.name[locale]} align="start" />
        </div>
        <div
          className={`relative flex flex-col justify-end overflow-hidden rounded-2xl ${
            hasImage ? "aspect-4/3 sm:aspect-3/1" : "bg-muted"
          }`}
        >
          {hasImage && (
            <>
              <ArtDirectedImage desktopUrl={imageUrl} mobileUrl={(mobileImageUrl ?? imageUrl)!} priority />
              <div className="absolute inset-0 bg-linear-to-t from-black/70 via-black/25 to-transparent" />
            </>
          )}
          <div className={`relative flex flex-col gap-2 p-5 sm:p-8 ${hasImage ? "text-white" : "text-foreground"}`}>
            <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight sm:text-4xl">{collection.name[locale]}</h1>
            {collection.description && (
              <p className={`max-w-2xl text-sm sm:text-base ${hasImage ? "text-white/90" : "text-muted-foreground"}`}>
                {collection.description[locale]}
              </p>
            )}
            {collection.youtubeVideoId && (
              <div className="mt-2">
                <YouTubeVideoButton
                  videoId={collection.youtubeVideoId}
                  label={t("watchVideo")}
                  title={collection.name[locale]}
                  variant={hasImage ? "light" : "dark"}
                />
              </div>
            )}
            {collection.endDate && (
              <p className={`text-xs font-semibold ${hasImage ? "text-white/80" : "text-muted-foreground"}`}>
                {t("availableUntil", { date: formatDate(collection.endDate) })}
              </p>
            )}
          </div>
        </div>
      </section>

      <ShopAllProductsPage
        categories={categories}
        initialData={productsPage}
        garageVehicles={garageVehicles}
        initialOnSale={false}
        initialCollectionId={collection.id}
        title={t("productsHeading")}
      />
    </>
  );
}
