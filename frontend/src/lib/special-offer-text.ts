// Special-offer banners: the highlight line ("-20%", "უფასო მონტაჟი") is
// sized by its length, so a longer accent shrinks instead of overflowing
// the card. Shared by the storefront card and the admin form's preview so
// both show the same thing.
export type HighlightSize = "large" | "medium" | "small";

export function highlightSize(text: string): HighlightSize {
  const length = text.trim().length;
  if (length <= 12) return "large";
  if (length <= 22) return "medium";
  return "small";
}

// Storefront card classes (phone / sm+).
export const HIGHLIGHT_CARD_CLASS: Record<HighlightSize, string> = {
  large: "text-2xl sm:text-4xl",
  medium: "text-xl sm:text-3xl",
  small: "text-lg sm:text-2xl",
};
