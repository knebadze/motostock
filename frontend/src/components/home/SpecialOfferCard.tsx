"use client";

import Image from "next/image";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { resolveMediaUrl } from "@/lib/api/client";
import { buildSpecialOfferHref, trackSpecialOfferClick, type SpecialOffer } from "@/lib/api/special-offers";
import { ArtDirectedImage } from "@/components/shared/ArtDirectedImage";
import { OFFER_HIGHLIGHT_CLASS, OFFER_TITLE_CLASS, resolveHighlightSize } from "@/lib/text-size";

const IMAGE_CLASS = "object-cover object-right transition-transform duration-500 group-hover:scale-[1.03]";

// One banner of the homepage SPECIAL_OFFERS section (SpecialOffersSection).
// Client-side only for the click counter; `endsLabel` is computed on the
// server so the "N days left" text can't differ between render passes.
export function SpecialOfferCard({
  offer,
  wide,
  endsLabel,
}: {
  offer: SpecialOffer;
  wide: boolean;
  endsLabel: string;
}) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const cardImage = resolveMediaUrl(offer.imageUrl);
  const wideImage = resolveMediaUrl(offer.wideImageUrl);
  // Phones always show the card image (one offer per row there anyway);
  // a full-row offer on sm+ shows its wide image.
  const singleImage = wide ? (wideImage ?? cardImage) : cardImage;

  return (
    <Link
      href={buildSpecialOfferHref(offer)}
      onClick={() => trackSpecialOfferClick(offer.id)}
      className={`group relative flex min-h-48 rounded-2xl shadow-sm transition-shadow hover:shadow-lg sm:min-h-0 ${
        wide ? "sm:col-span-2 sm:aspect-6/1" : "sm:aspect-3/1"
      }`}
      style={{ backgroundColor: offer.backgroundColor }}
    >
      {/* Phones: the image takes only the right part of the card, so the
          text (left) never sits on top of the product. sm+: full cover,
          faded into the background color under the text. */}
      {/* Only the background layers clip (rounded corners, image zoom) —
          not the card, so a longer text makes the card taller instead of
          being cut off (aspect-ratio is just the minimum then). */}
      <div className="absolute inset-0 overflow-hidden rounded-2xl">
        <div className="absolute inset-y-0 right-0 w-[55%] sm:inset-0 sm:w-full">
          {wide && wideImage && cardImage ? (
            <ArtDirectedImage desktopUrl={wideImage} mobileUrl={cardImage} priority={false} className={IMAGE_CLASS} />
          ) : singleImage ? (
            <Image
              src={singleImage}
              alt=""
              fill
              sizes={wide ? "(min-width: 1152px) 1120px, 100vw" : "(min-width: 640px) 50vw, 55vw"}
              className={IMAGE_CLASS}
            />
          ) : null}
        </div>
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to right, ${offer.backgroundColor} 0%, ${offer.backgroundColor} 40%, ${offer.backgroundColor}00 70%)`,
          }}
        />
      </div>
      <span className="absolute right-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
        {endsLabel}
      </span>
      <div className="relative flex max-w-[60%] flex-col justify-center gap-1 p-5 sm:max-w-[65%] sm:p-7">
        <p className={`font-extrabold leading-tight ${OFFER_TITLE_CLASS[offer.titleSize]}`} style={{ color: offer.titleColor }}>
          {offer.title[locale]}
        </p>
        {offer.highlight && (
          <p
            className={`font-black leading-tight ${OFFER_HIGHLIGHT_CLASS[resolveHighlightSize(offer.highlightSize, offer.highlight[locale])]}`}
            style={{ color: offer.highlightColor }}
          >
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
