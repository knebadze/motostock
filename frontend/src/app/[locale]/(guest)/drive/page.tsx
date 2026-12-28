import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buildCanonicalUrl, getAlternateLanguages } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { buildSocialMetadata } from "@/lib/share-metadata";
import { getPublicDriveMenuFromServer, getPublicGalleryFromServer } from "@/lib/api/server";
import { toCarouselImages } from "@/lib/gallery";
import { resolveMediaUrl } from "@/lib/api/client";
import { formatPrice } from "@/lib/format";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "@/components/shop/Breadcrumb";
import { ImageCarousel } from "@/components/shared/ImageCarousel";

type Locale = "ka" | "en" | "ru";

// The banner photo: put it in public/drive/ and set the path here, e.g.
// "/drive/hero.jpg" (wide, ~1920×700). Empty = no photo yet.
const DRIVE_HERO_IMAGE = "";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Drive" });
  const title = t("metaTitle", { siteName: siteConfig.name });
  const description = t("metaDescription", { siteName: siteConfig.name });
  const pathname = "/drive";
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: buildCanonicalUrl(pathname, locale), languages: getAlternateLanguages(pathname) },
    ...(await buildSocialMetadata({ locale, title, description, pathname })),
  };
}

// "Drive": the waiting café. Its menu (admin-managed: name, price, photo —
// /admin/drive-menu) and the space's photos, with a link to the map.
export default async function DrivePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const localeKey = locale as Locale;
  // "ჩვენი სივრცე" gallery: admin-managed (/admin/gallery, page "DRIVE").
  const [t, menu, galleryRows] = await Promise.all([
    getTranslations({ locale, namespace: "Drive" }),
    getPublicDriveMenuFromServer(),
    getPublicGalleryFromServer("DRIVE"),
  ]);

  const gallery = toCarouselImages(galleryRows, (number) => t("galleryImageAlt", { number }));

  return (
    <>
      <PageHero
        title={t("heroTitle")}
        subtitle={t("heroSubtitle")}
        imageUrl={DRIVE_HERO_IMAGE}
        align="start"
        actions={
          <a
            href="#menu"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("menuButton")}
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path d="M12 5v14M6 13l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        }
        breadcrumb={
          <Breadcrumb chain={[]} currentLabel={t("heroTitle")} variant={DRIVE_HERO_IMAGE ? "dark" : "light"} align="start" />
        }
      />

      <div className="mx-auto grid max-w-site grid-cols-1 gap-12 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-16 lg:px-8">
        <section id="menu" className="scroll-mt-32 lg:scroll-mt-44">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("menuHeading")}</h2>
          {menu.length === 0 ? (
            <p className="mt-6 text-muted-foreground">{t("menuEmpty")}</p>
          ) : (
            <ul className="mt-6 flex flex-col gap-4">
              {menu.map((item) => {
                const imageUrl = resolveMediaUrl(item.imageUrl);
                return (
                  <li key={item.id} className="flex items-center gap-4">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-20">
                      {imageUrl && (
                        <Image src={imageUrl} alt="" fill sizes="80px" className="object-cover" />
                      )}
                    </div>
                    {/* Name … dotted leader … price, on one line. */}
                    <div className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span className="text-base font-semibold sm:text-lg">{item.name[localeKey]}</span>
                      <span aria-hidden="true" className="min-w-4 flex-1 border-b-2 border-dotted border-muted-foreground/40" />
                      <span className="shrink-0 text-base font-bold sm:text-lg">{formatPrice(item.price)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {gallery.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("spaceHeading")}</h2>
            <div className="mt-6 overflow-hidden rounded-2xl">
              <ImageCarousel images={gallery} aspectClassName="aspect-video" />
            </div>
          </section>
        )}
      </div>
    </>
  );
}
