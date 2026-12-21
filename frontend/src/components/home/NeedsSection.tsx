import { Link } from "@/i18n/navigation";
import { resolveMediaUrl } from "@/lib/api/client";
import { ArtDirectedImage } from "@/components/shared/ArtDirectedImage";
import type { CollectionCard } from "@/lib/api/collections";

// Homepage "შეარჩიე საჭიროების მიხედვით": the admin-picked collections as
// photo cards (title + yellow arrow), each opening its collection page
// (banner, video, products). Picked and ordered in the admin's homepage
// sections; a card shows only while its collection is live.
export function NeedsSection({
  title,
  cards,
  locale,
}: {
  title: string;
  cards: CollectionCard[];
  locale: "ka" | "en" | "ru";
}) {
  if (cards.length === 0) return null;

  return (
    <section className="mx-auto max-w-site px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <h2 className="mb-6 text-2xl font-bold tracking-tight sm:mb-8 sm:text-3xl">{title}</h2>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {cards.map((card) => {
          const imageUrl = resolveMediaUrl(card.imageUrl);
          const mobileImageUrl = resolveMediaUrl(card.mobileImageUrl);
          return (
            <li key={card.id}>
              <Link
                href={`/collections/${card.slug}`}
                className="group relative isolate block aspect-[4/3] overflow-hidden rounded-2xl bg-slate-800 shadow-sm"
              >
                {(imageUrl || mobileImageUrl) && (
                  <div className="absolute inset-0 transition-transform duration-500 group-hover:scale-105">
                    <ArtDirectedImage desktopUrl={imageUrl} mobileUrl={(mobileImageUrl ?? imageUrl)!} priority={false} />
                  </div>
                )}
                <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4 sm:p-5">
                  <h3 className="text-lg leading-tight font-bold text-white sm:text-2xl">{card.name[locale]}</h3>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:translate-x-0.5">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
