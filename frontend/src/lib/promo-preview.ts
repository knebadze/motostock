import type { HeroSlide } from "@/lib/api/hero-slides";
import type { SpecialOffer } from "@/lib/api/special-offers";

// "See it before publishing": the admin form writes its unsaved state here
// and opens /{locale}/preview, which renders it with the real storefront
// components. A separate window (not an iframe — the site is served with
// X-Frame-Options DENY / frame-ancestors 'none' against clickjacking), so
// the phone preview is a real 390px-wide viewport with the real
// breakpoints. localStorage is same-origin, and its `storage` event
// updates the preview live while the admin keeps editing. Picked images are
// blob: URLs, which a same-origin window can load while the form is open.
export const PROMO_PREVIEW_STORAGE_KEY = "motostock:promo-preview";

export type PromoPreviewDraft = { kind: "slide"; slide: HeroSlide } | { kind: "offer"; offer: SpecialOffer };

export function writePromoPreviewDraft(draft: PromoPreviewDraft): void {
  try {
    localStorage.setItem(PROMO_PREVIEW_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage blocked (private mode etc.) — the preview just shows its empty state.
  }
}

export function openPromoPreview(device: "desktop" | "mobile"): void {
  const url = "/ka/preview";
  if (device === "mobile") {
    window.open(url, "motostock-preview-mobile", "popup,width=390,height=844");
  } else {
    window.open(url, "motostock-preview-desktop");
  }
}
