// Shared by the storefront slider (HeroSlider.tsx) and the admin form's live
// preview (HeroSlideFormModal.tsx), so both draw the exact same overlay.

/** Default overlay strength — the slider's original fixed look. */
export const DEFAULT_HERO_OVERLAY_OPACITY = 70;

/** Text color used when a slide has none set (textColor null). */
export const DEFAULT_HERO_TEXT_COLOR = "#ffffff";

/**
 * The dark gradient over a slide's image: `opacity`% black at the bottom,
 * 3/7 of that at mid-height (the original 70% → 30%), clear at the top.
 */
export function heroOverlayBackground(opacity: number): string {
  const bottom = Math.min(Math.max(opacity, 0), 100) / 100;
  const middle = (bottom * 3) / 7;
  return `linear-gradient(to top, rgba(0, 0, 0, ${bottom}) 0%, rgba(0, 0, 0, ${middle.toFixed(3)}) 50%, transparent 100%)`;
}
