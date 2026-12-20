import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { resolveMediaUrl } from "@/lib/api/client";
import { buildSpecialOfferHref, type SpecialOffer } from "@/lib/api/special-offers";
import { ArtDirectedImage } from "@/components/shared/ArtDirectedImage";

const clockIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-4"
    aria-hidden
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

// Homepage "სპეციალური შეთავაზებები": time-limited promo banners, two per
// row. With an odd count the last one spans the whole row and shows its
// wide image (phones, one per row anyway, always get the card image) — so
// when one of two offers ends, the other fills the space instead of
// leaving a hole. Renders nothing when no offer is live.
export function SpecialOffersSection({ title, offers }: { title: string; offers: SpecialOffer[] }) {
  const t = useTranslations("SpecialOffers");
  if (offers.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/25 px-3 py-1 text-xs font-semibold text-foreground">
          {clockIcon}
          {t("limitedBadge")}
        </span>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {offers.map((offer, index) => (
          <SpecialOfferCard
            key={offer.id}
            offer={offer}
            wide={offers.length % 2 === 1 && index === offers.length - 1}
          />
        ))}
      </div>
    </section>
  );
}

function SpecialOfferCard({ offer, wide }: { offer: SpecialOffer; wide: boolean }) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const cardImage = resolveMediaUrl(offer.imageUrl);
  const wideImage = resolveMediaUrl(offer.wideImageUrl);

  return (
    <Link
      href={buildSpecialOfferHref(offer)}
      className={`group relative flex min-h-44 overflow-hidden rounded-2xl shadow-sm transition-shadow hover:shadow-lg ${
        wide ? "sm:col-span-2 sm:aspect-6/1" : "sm:aspect-3/1"
      } sm:min-h-0`}
      style={{ backgroundColor: offer.backgroundColor }}
    >
      {wide && wideImage && cardImage ? (
        // Phones: card image; sm+: the full-row wide one.
        <ArtDirectedImage desktopUrl={wideImage} mobileUrl={cardImage} priority={false} />
      ) : (wide ? wideImage ?? cardImage : cardImage) ? (
        <Image
          src={(wide ? wideImage ?? cardImage : cardImage)!}
          alt=""
          fill
          sizes={wide ? "(min-width: 1152px) 1120px, 100vw" : "(min-width: 640px) 50vw, 100vw"}
          className="object-cover object-right transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : null}
      {/* Fades the image into the background color behind the text. */}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to right, ${offer.backgroundColor} 0%, ${offer.backgroundColor}e6 30%, ${offer.backgroundColor}00 65%)`,
        }}
      />
      <div className="relative flex max-w-[70%] flex-col justify-center gap-1 p-6 sm:p-7">
        <p className="text-xl font-extrabold leading-tight sm:text-2xl" style={{ color: offer.titleColor }}>
          {offer.title[locale]}
        </p>
        {offer.highlight && (
          <p className="text-3xl font-black leading-tight sm:text-4xl" style={{ color: offer.highlightColor }}>
            {offer.highlight[locale]}
          </p>
        )}
        <span
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold transition-transform group-hover:translate-x-1"
          style={{ color: offer.buttonColor }}
        >
          {offer.buttonLabel[locale]} →
        </span>
      </div>
    </Link>
  );
}
