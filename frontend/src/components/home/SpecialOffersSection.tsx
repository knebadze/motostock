import { useTranslations } from "next-intl";
import type { SpecialOffer } from "@/lib/api/special-offers";
import { formatDate } from "@/lib/format";
import { SpecialOfferCard } from "./SpecialOfferCard";

const TBILISI_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Within this many days of the end, show a countdown instead of the date.
const COUNTDOWN_DAYS = 7;

// Whole calendar days (Tbilisi) from today to the offer's last day.
function daysUntil(endDate: string): number {
  const todayTbilisi = new Date(Date.now() + TBILISI_OFFSET_MS).toISOString().slice(0, 10);
  return Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${todayTbilisi}T00:00:00Z`)) / DAY_MS);
}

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

  function endsLabel(endDate: string): string {
    const days = daysUntil(endDate);
    if (days <= 0) return t("endsToday");
    if (days === 1) return t("endsTomorrow");
    if (days <= COUNTDOWN_DAYS) return t("daysLeft", { count: days });
    return t("endsOn", { date: formatDate(endDate) });
  }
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
            endsLabel={endsLabel(offer.endDate)}
          />
        ))}
      </div>
    </section>
  );
}
