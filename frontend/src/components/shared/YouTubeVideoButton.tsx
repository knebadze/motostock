"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/shared/Modal";

// A "watch the video" button that opens a YouTube video in a pop-up.
// youtube-nocookie.com (privacy-enhanced embed: no tracking cookies until
// the visitor plays it) — allowed in the CSP's frame-src (proxy.ts). The
// iframe only exists while the pop-up is open, so closing it stops playback.
export function YouTubeVideoButton({
  videoId,
  label,
  title,
  variant = "light",
}: {
  videoId: string;
  label: string;
  // The pop-up's (and iframe's) title.
  title: string;
  // "light": a white outline button, for use on a dark photo banner.
  variant?: "light" | "dark";
}) {
  const tCommon = useTranslations("Common");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-11 items-center gap-3 rounded-full border-2 px-5 py-2 text-sm font-semibold transition-colors sm:text-base ${
          variant === "light"
            ? "border-white text-white hover:bg-white/15"
            : "border-foreground text-foreground hover:bg-muted"
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor">
          <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
        </svg>
        {label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} size="3xl" closeLabel={tCommon("modal.close")}>
        {open && (
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
              title={title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="absolute inset-0 size-full"
            />
          </div>
        )}
      </Modal>
    </>
  );
}
