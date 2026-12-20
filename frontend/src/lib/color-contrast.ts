// WCAG 2.x contrast ratio between two #RRGGBB colors (1 = identical,
// 21 = black on white). The admin forms use it to warn about text an
// admin-picked color pair would make hard to read.
function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  const [r, g, b] = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

// WCAG AA minimums: 3:1 for large/bold text, 4.5:1 for normal text.
export const MIN_CONTRAST_LARGE_TEXT = 3;
export const MIN_CONTRAST_NORMAL_TEXT = 4.5;
