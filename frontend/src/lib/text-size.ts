// Admin-chosen banner text sizes (backend enum TextSize) — what each step
// looks like in each place. AUTO = that place's default look (for a special
// offer's highlight: picked by the text's length, so a long accent shrinks
// instead of overflowing). Class strings stay literal so Tailwind sees them.
export type TextSize = "AUTO" | "SMALL" | "MEDIUM" | "LARGE";
type FixedSize = Exclude<TextSize, "AUTO">;

export const TEXT_SIZE_OPTIONS: { value: TextSize; label: string }[] = [
  { value: "AUTO", label: "ავტომატური" },
  { value: "SMALL", label: "პატარა" },
  { value: "MEDIUM", label: "საშუალო" },
  { value: "LARGE", label: "დიდი" },
];

// Storefront (phone / sm+).
export const HERO_TITLE_CLASS: Record<TextSize, string> = {
  AUTO: "text-2xl sm:text-5xl",
  SMALL: "text-xl sm:text-3xl",
  MEDIUM: "text-2xl sm:text-4xl",
  LARGE: "text-3xl sm:text-6xl",
};
export const HERO_SUBTITLE_CLASS: Record<TextSize, string> = {
  AUTO: "text-base sm:text-lg",
  SMALL: "text-sm sm:text-base",
  MEDIUM: "text-base sm:text-lg",
  LARGE: "text-lg sm:text-2xl",
};
export const OFFER_TITLE_CLASS: Record<TextSize, string> = {
  AUTO: "text-lg sm:text-2xl",
  SMALL: "text-base sm:text-xl",
  MEDIUM: "text-lg sm:text-2xl",
  LARGE: "text-xl sm:text-3xl",
};
export const OFFER_HIGHLIGHT_CLASS: Record<FixedSize, string> = {
  SMALL: "text-lg sm:text-2xl",
  MEDIUM: "text-xl sm:text-3xl",
  LARGE: "text-2xl sm:text-4xl",
};

// Admin forms' small inline previews — the same steps, scaled down.
export const PREVIEW_TITLE_CLASS: Record<TextSize, string> = {
  AUTO: "text-base",
  SMALL: "text-sm",
  MEDIUM: "text-base",
  LARGE: "text-lg",
};
// Hero slide title in the slide form's mini preview (AUTO is the slider's
// big default, between MEDIUM and LARGE).
export const PREVIEW_HERO_TITLE_CLASS: Record<TextSize, string> = {
  AUTO: "text-lg",
  SMALL: "text-sm",
  MEDIUM: "text-base",
  LARGE: "text-xl",
};
export const PREVIEW_SUBTITLE_CLASS: Record<TextSize, string> = {
  AUTO: "text-sm",
  SMALL: "text-xs",
  MEDIUM: "text-sm",
  LARGE: "text-base",
};
export const PREVIEW_HIGHLIGHT_CLASS: Record<FixedSize, string> = {
  SMALL: "text-lg",
  MEDIUM: "text-xl",
  LARGE: "text-2xl",
};

// A special offer's highlight size: the admin's pick, or (AUTO) by length.
export function resolveHighlightSize(size: TextSize, text: string): FixedSize {
  if (size !== "AUTO") return size;
  const length = text.trim().length;
  if (length <= 12) return "LARGE";
  if (length <= 22) return "MEDIUM";
  return "SMALL";
}
