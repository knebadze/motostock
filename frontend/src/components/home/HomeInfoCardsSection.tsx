"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

// "ყველაფერი ერთ სივრცეში" — the shop's services as four tall media cards
// (workshop, special-order service, tow truck, Drive café), each linking to
// its own page. Static, hand-authored content (not admin/DB-driven) — same
// convention as the About page's "why us" grid.
//
// Media per card: a short looping video (MP4/WebM — far smaller than a GIF
// of the same clip, and pausable), a GIF, or a single photo. Put the files
// in public/home/showcase/ and set `media` below; until then a card shows a
// dark placeholder. A video autoplays muted, unless the visitor prefers
// reduced motion, and always has a pause/play button (moving content must be
// stoppable — WCAG 2.2.2). A GIF can't be paused, so prefer a video.
type CardMedia =
  | { type: "video"; src: string; poster?: string }
  | { type: "image"; src: string } // a photo or a GIF
  | null;

type ShowcaseCard = {
  key: "workshop" | "specialOrder" | "towTruck" | "drive";
  href: string;
  media: CardMedia;
};

const CARDS: ShowcaseCard[] = [
  { key: "workshop", href: "/service", media: null },
  // Pages still to be built — see the request that added this section.
  { key: "specialOrder", href: "/special-order", media: null },
  { key: "towTruck", href: "/tow-truck", media: null },
  { key: "drive", href: "/drive", media: null },
];

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5}>
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CardVideo({ src, poster, pauseLabel, playLabel }: { src: string; poster?: string; pauseLabel: string; playLabel: string }) {
  const reducedMotion = usePrefersReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  // Autoplay (muted, so browsers allow it) — not for reduced-motion visitors.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (reducedMotion) {
      video.pause();
      return;
    }
    video.play().catch(() => {});
  }, [reducedMotion]);

  return (
    <>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden="true"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="absolute inset-0 size-full object-cover"
      />
      <button
        type="button"
        onClick={() => {
          const video = videoRef.current;
          if (!video) return;
          if (video.paused) video.play().catch(() => {});
          else video.pause();
        }}
        aria-label={playing ? pauseLabel : playLabel}
        className="absolute top-3 right-3 z-20 flex size-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
      >
        {playing ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="currentColor">
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
          </svg>
        )}
      </button>
    </>
  );
}

export function HomeInfoCardsSection() {
  const t = useTranslations("HomeInfoCards");

  return (
    <section className="mx-auto max-w-site px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <h2 className="mb-6 text-2xl font-bold tracking-tight sm:mb-8 sm:text-3xl">{t("heading")}</h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        {CARDS.map((card) => (
          <div
            key={card.key}
            className="group relative isolate aspect-3/4 overflow-hidden rounded-2xl border-2 border-transparent bg-slate-900 shadow-sm transition-colors focus-within:border-primary hover:border-primary"
          >
            {card.media?.type === "video" ? (
              <CardVideo
                src={card.media.src}
                poster={card.media.poster}
                pauseLabel={t("pauseVideo")}
                playLabel={t("playVideo")}
              />
            ) : card.media?.type === "image" ? (
              <Image
                src={card.media.src}
                alt=""
                fill
                // A GIF must not go through the image optimizer (it would
                // come out as a still frame).
                unoptimized={card.media.src.toLowerCase().endsWith(".gif")}
                sizes="(min-width: 1024px) 25vw, 50vw"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              // Placeholder until the card's photo/video is added.
              <div aria-hidden="true" className="absolute inset-0 bg-linear-to-br from-slate-700 via-slate-800 to-slate-950" />
            )}

            {/* Darkens the bottom so the white title and the button stay readable on any image. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 bg-linear-to-t from-black/85 via-black/35 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 p-3 sm:gap-4 sm:p-5">
              <h3 className="text-lg leading-tight font-bold text-white sm:text-2xl">
                {/* "driveTitle" is the longer "Drive — მოსაცდელი სივრცე" kept for its page. */}
                {t(card.key === "drive" ? "driveCardTitle" : `${card.key}Title`)}
              </h3>
              <Link
                href={card.href}
                className="flex min-h-11 items-center justify-between gap-1.5 rounded-full bg-primary px-3 py-2 text-xs leading-tight font-bold text-primary-foreground transition-colors hover:bg-primary-hover sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"
              >
                {/* Two cards per row even on a 320px phone (~140px each): the
                    label wraps there instead of truncating to "გამოძა…". */}
                <span className="min-w-0 sm:truncate">{t(`${card.key}Button`)}</span>
                <ArrowIcon />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
