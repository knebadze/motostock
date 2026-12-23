import type { ReactNode } from "react";
import Image from "next/image";

// A page banner (content pages and, via components/shop/ShopHero.tsx, the
// shop's category pages): a full-width photo under a dark scrim, the page's
// <h1>, an optional subtitle and its breadcrumb. Without a photo it falls
// back to a muted background.
export function PageHero({
  title,
  subtitle,
  imageUrl,
  videoUrl,
  breadcrumb,
  actions,
  align = "center",
}: {
  title: string;
  subtitle?: string;
  // A file under public/ (e.g. "/service/hero.jpg"); empty = no photo yet.
  imageUrl?: string;
  // Optional background video under public/ (e.g. "/service/hero.mp4") —
  // muted, looping; imageUrl is its poster while it loads.
  videoUrl?: string;
  // A <Breadcrumb variant={imageUrl ? "dark" : "light"} … /> for this page.
  breadcrumb: ReactNode;
  // Optional button(s) under the subtitle (e.g. a "call" button).
  actions?: ReactNode;
  // "start": text on the left over a left-to-right fade (the photo's right
  // side stays clear) — pass the breadcrumb align="start" too.
  align?: "center" | "start";
}) {
  const hasImage = Boolean(imageUrl || videoUrl);
  const start = align === "start";
  return (
    <section className="relative flex min-h-38 items-center justify-center overflow-hidden border-b border-border sm:min-h-75 lg:min-h-95">
      {hasImage ? (
        <>
          {videoUrl ? (
            <video
              className="absolute inset-0 size-full object-cover"
              src={videoUrl}
              poster={imageUrl || undefined}
              autoPlay
              muted
              loop
              playsInline
              aria-hidden="true"
            />
          ) : (
            // next/image, not a CSS background: the banner is usually the
            // page's LCP element — this way it's resized/re-encoded per
            // viewport (AVIF/WebP) and preloaded from <head> instead of
            // being discovered only once the stylesheet has applied.
            <Image src={imageUrl!} alt="" fill preload sizes="100vw" className="object-cover object-center" />
          )}
          <div
            className={`absolute inset-0 ${
              // Left-aligned text gets a left-to-right fade from sm up; on
              // phones the text spans the full width, so it gets an even
              // dim there (the fade left its right half over bright photo).
              start
                ? "bg-black/60 sm:bg-transparent sm:bg-linear-to-r sm:from-black/80 sm:via-black/55 sm:to-black/10"
                : "bg-black/50"
            }`}
          />
        </>
      ) : (
        <div className="absolute inset-0 bg-muted/60" />
      )}
      <div
        className={`relative mx-auto w-full max-w-site px-4 py-8 sm:px-6 lg:px-8 ${start ? "text-left" : "text-center"}`}
      >
        <h1
          className={`text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl ${
            hasImage ? "text-white drop-shadow-md" : "text-foreground"
          }`}
        >
          {title}
        </h1>
        {subtitle && (
          <p
            className={`mt-3 max-w-2xl text-sm font-medium sm:text-lg ${start ? "" : "mx-auto"} ${
              hasImage ? "text-white/90 drop-shadow" : "text-muted-foreground"
            }`}
          >
            {subtitle}
          </p>
        )}
        {actions && <div className={`mt-5 flex flex-wrap gap-3 ${start ? "" : "justify-center"}`}>{actions}</div>}
        <div className="mt-4">{breadcrumb}</div>
      </div>
    </section>
  );
}
