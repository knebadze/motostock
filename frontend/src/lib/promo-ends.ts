import { formatDate } from "@/lib/format";

const TBILISI_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Within this many days of the end, a countdown instead of the date.
const COUNTDOWN_DAYS = 7;

// Whole Tbilisi calendar days from today to `endDate` (a "YYYY-MM-DD" last
// day): 0 = ends today.
export function daysUntilTbilisi(endDate: string, now = Date.now()): number {
  const today = new Date(now + TBILISI_OFFSET_MS).toISOString().slice(0, 10);
  return Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

type PromoEndsTranslator = (key: "endsToday" | "endsTomorrow" | "daysLeft" | "endsOn", values?: Record<string, string | number>) => string;

// "ends today" / "ends tomorrow" / "N days left" / "until 31.12.2026" —
// the deadline pill on hero slides and special offers ("PromoEnds"
// messages). Computed on the server (page/section), so the text can't
// differ between the server render and hydration around midnight.
export function promoEndsLabel(endDate: string, t: PromoEndsTranslator, now = Date.now()): string {
  const days = daysUntilTbilisi(endDate, now);
  if (days <= 0) return t("endsToday");
  if (days === 1) return t("endsTomorrow");
  if (days <= COUNTDOWN_DAYS) return t("daysLeft", { count: days });
  return t("endsOn", { date: formatDate(endDate) });
}
