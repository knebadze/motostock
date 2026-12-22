import { pruneStaleVisitorData } from "../visitors/visitors.service.js";
import { pruneStaleAuthArtifacts } from "../auth/auth.service.js";
import { pruneStaleGuestProductViews } from "../product-views/product-views.service.js";
import { pruneStaleGuestVehicleListingViews } from "../vehicle-listing-views/vehicle-listing-views.service.js";
import { pruneOrphanedRichTextImages } from "../media/media.service.js";
import { fetchNbgUsdToGelRate } from "../vehicle-listing/exchange-rate.service.js";
import { sendBirthdayEmails } from "../users/birthday-email.service.js";
import { pruneOldErrorLogs } from "../error-logs/error-logs.service.js";
import { pruneOldAuthEvents } from "../fraud/fraud.service.js";
import { pruneStaleGuestCollections } from "./guest-collections-prune.js";
import { pruneSuccessfulJobRuns } from "./job-runs-prune.js";
import { deactivateExpired } from "./expired-deactivate.js";
import {
  EXPIRED_COLLECTION_RETENTION_DAYS,
  pruneExpiredCollections,
} from "../collections/collections-prune.js";
import { pruneExpiredSpecialOffers } from "../special-offers/special-offers.service.js";
import {
  RESOLVED_CALLBACK_RETENTION_DAYS,
  pruneResolvedCallbackRequests,
} from "../callback-requests/callback-requests-prune.js";
import type { ScheduledJobKey } from "./scheduled-jobs.schema.js";

// number for count-style detail (every existing prune job), string for
// FETCH_USD_GEL_RATE's fetched-date value.
export type JobResult = { itemsAffected: number; detail?: Record<string, number | string> };

// The fallback slot for a job with no explicit `cron` below (currently none
// — every job now sets its own, staggered a couple minutes apart starting
// here, so they don't all fire in the same instant and open a burst of DB
// connections at once; see each job's own `cron` comment). Kept as a real
// fallback (not deleted) since server.ts and scheduled-jobs.service.ts both
// still read `job.cron ?? DEFAULT_JOB_CRON` — a job added later without its
// own `cron` lands here.
export const DEFAULT_JOB_CRON = "0 3 * * *";

export type JobDefinition = {
  key: ScheduledJobKey;
  labelKa: string;
  run: () => Promise<JobResult>;
  // Asia/Tbilisi cron expression, defaults to DEFAULT_JOB_CRON (03:00) — see
  // BIRTHDAY_EMAIL below for why a job would override it.
  cron?: string;
};

// Derives the admin-facing "ყოველდღე HH:MM (თბილისის დრო)" label straight
// from a job's own `cron` field instead of a second, separately-maintained
// label string — the two drifting apart (schedule changed, label forgotten)
// is exactly the bug this replaces. Handles the two shapes used here: daily
// "M H * * *" and monthly "M H D * *".
// The most recent moment (at or before `now`) a job's cron should have
// fired, Tbilisi time (UTC+4 all year — Georgia has no DST). Handles the
// shapes these jobs use: daily "m h * * *" and monthly "m h d * *"; anything
// else returns null (the caller then treats the job as not missed).
const TBILISI_OFFSET_MS = 4 * 60 * 60 * 1000;
export function previousCronRun(cronExpression: string, now: Date = new Date()): Date | null {
  const [minute, hour, dayOfMonth, month, dayOfWeek] = cronExpression.trim().split(/\s+/);
  const m = Number(minute);
  const h = Number(hour);
  if (!Number.isInteger(m) || !Number.isInteger(h) || month !== "*" || dayOfWeek !== "*") return null;
  // Work in "Tbilisi wall-clock as UTC" and shift back at the end.
  const local = new Date(now.getTime() + TBILISI_OFFSET_MS);
  const toUtc = (date: Date) => new Date(date.getTime() - TBILISI_OFFSET_MS);
  if (dayOfMonth === "*") {
    const candidate = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m));
    if (candidate > local) candidate.setUTCDate(candidate.getUTCDate() - 1);
    return toUtc(candidate);
  }
  const d = Number(dayOfMonth);
  if (!Number.isInteger(d) || d < 1 || d > 28) return null;
  const candidate = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), d, h, m));
  if (candidate > local) candidate.setUTCMonth(candidate.getUTCMonth() - 1);
  return toUtc(candidate);
}

export function formatCronScheduleLabel(cronExpression: string): string {
  const [minute, hour, dayOfMonth] = cronExpression.split(" ");
  const pad = (value: string) => value.padStart(2, "0");
  const when = dayOfMonth && dayOfMonth !== "*" ? `ყოველი თვის ${dayOfMonth}-ში` : "ყოველდღე";
  return `${when} ${pad(hour)}:${pad(minute)} (თბილისის დრო)`;
}

// Wires each existing prune function (none of them changed — see
// server.ts's old runDailyPrune) into the common { itemsAffected, detail }
// shape scheduled-jobs.service.ts persists. The 4 different return shapes
// (a plain count, or a named-counts object) are normalized here rather than
// changing any of those functions' own signatures.
export const JOB_DEFINITIONS: JobDefinition[] = [
  {
    key: "DAILY_PRUNE_VISITOR_DATA",
    labelKa: "ვიზიტორთა მონაცემების გასუფთავება",
    // Base slot — every other prune/fetch job below is offset a couple
    // minutes past this one (see DEFAULT_JOB_CRON's comment).
    cron: "0 3 * * *",
    run: async () => {
      const { presenceDeleted, visitsDeleted } = await pruneStaleVisitorData();
      return { itemsAffected: presenceDeleted + visitsDeleted, detail: { presenceDeleted, visitsDeleted } };
    },
  },
  {
    key: "DAILY_PRUNE_AUTH_ARTIFACTS",
    labelKa: "სესიების და ტოკენების გასუფთავება",
    cron: "2 3 * * *",
    run: async () => {
      const { sessionsDeleted, passwordResetTokensDeleted, emailVerificationTokensDeleted } =
        await pruneStaleAuthArtifacts();
      return {
        itemsAffected: sessionsDeleted + passwordResetTokensDeleted + emailVerificationTokensDeleted,
        detail: { sessionsDeleted, passwordResetTokensDeleted, emailVerificationTokensDeleted },
      };
    },
  },
  {
    key: "DAILY_PRUNE_GUEST_PRODUCT_VIEWS",
    labelKa: "სტუმრების პროდუქტის ნახვების გასუფთავება",
    cron: "4 3 * * *",
    run: async () => ({ itemsAffected: await pruneStaleGuestProductViews() }),
  },
  {
    key: "DAILY_PRUNE_GUEST_VEHICLE_LISTING_VIEWS",
    labelKa: "სტუმრების ტექნიკის განცხადებების ნახვების გასუფთავება",
    cron: "6 3 * * *",
    run: async () => ({ itemsAffected: await pruneStaleGuestVehicleListingViews() }),
  },
  {
    key: "FETCH_USD_GEL_RATE",
    labelKa: "USD/GEL კურსის განახლება (ეროვნული ბანკი)",
    cron: "8 3 * * *",
    run: async () => {
      const { rate, fetchedAt } = await fetchNbgUsdToGelRate();
      return { itemsAffected: 1, detail: { rate, fetchedAt: fetchedAt.toISOString() } };
    },
  },
  {
    key: "DAILY_PRUNE_RICH_TEXT_IMAGES",
    labelKa: "მიტოვებული სურათების გასუფთავება",
    // Last and furthest offset — this is the one genuinely heavier job here
    // (full-table scans across Product/VehicleCatalog/VehicleListing/Faq/
    // EmailTemplate description columns, see media.service.ts's
    // pruneOrphanedRichTextImages), so it runs after every lighter indexed
    // delete above has already finished.
    cron: "10 3 * * *",
    run: async () => ({ itemsAffected: await pruneOrphanedRichTextImages() }),
  },
  {
    key: "DAILY_PRUNE_ERROR_LOGS",
    labelKa: "შეცდომების ლოგის გასუფთავება (30 დღეზე ძველი)",
    // Light indexed delete (ErrorLog.createdAt) — slotted after the heavier
    // rich-text scan above rather than squeezed between the others.
    cron: "12 3 * * *",
    run: async () => ({ itemsAffected: await pruneOldErrorLogs() }),
  },
  {
    key: "DAILY_PRUNE_GUEST_COLLECTIONS",
    labelKa: "სტუმრების მიტოვებული კალათის, სურვილებისა და შედარების გასუფთავება",
    cron: "14 3 * * *",
    run: async () => {
      const { cartDeleted, wishlistDeleted, compareDeleted } = await pruneStaleGuestCollections();
      return {
        itemsAffected: cartDeleted + wishlistDeleted + compareDeleted,
        detail: { cartDeleted, wishlistDeleted, compareDeleted },
      };
    },
  },
  {
    key: "DAILY_PRUNE_AUTH_EVENTS",
    labelKa: "შესვლის ისტორიის გასუფთავება (180 დღეზე ძველი)",
    cron: "16 3 * * *",
    run: async () => ({ itemsAffected: await pruneOldAuthEvents() }),
  },
  {
    key: "DAILY_PRUNE_CALLBACK_REQUESTS",
    labelKa: `დამუშავებული დარეკვის თხოვნების წაშლა (${RESOLVED_CALLBACK_RETENTION_DAYS} დღეზე ძველი)`,
    cron: "18 3 * * *",
    run: async () => ({ itemsAffected: await pruneResolvedCallbackRequests() }),
  },
  {
    key: "DAILY_PRUNE_EXPIRED_COLLECTIONS",
    labelKa: `ვადაგასული კოლექციების წაშლა (დასრულებიდან ${EXPIRED_COLLECTION_RETENTION_DAYS} დღის შემდეგ)`,
    cron: "20 3 * * *",
    run: async () => ({ itemsAffected: await pruneExpiredCollections() }),
  },
  {
    key: "DAILY_PRUNE_EXPIRED_SPECIAL_OFFERS",
    labelKa: "ვადაგასული სპეციალური შეთავაზებების წაშლა",
    // Just past midnight, not the 03:00 batch: an offer that ended
    // yesterday is gone first thing (it already stopped showing at its
    // endDate, this only cleans up the row and its images).
    cron: "2 0 * * *",
    run: async () => ({ itemsAffected: await pruneExpiredSpecialOffers() }),
  },
  {
    key: "DAILY_DEACTIVATE_EXPIRED",
    labelKa: "ვადაგასული სლაიდებისა და კოლექციების გათიშვა",
    // Just past midnight: whatever ended yesterday is switched off first
    // thing (it already stopped showing at its endDate).
    cron: "1 0 * * *",
    run: async () => {
      const { slidesDeactivated, collectionsDeactivated } = await deactivateExpired();
      return {
        itemsAffected: slidesDeactivated + collectionsDeactivated,
        detail: { slidesDeactivated, collectionsDeactivated },
      };
    },
  },
  {
    key: "MONTHLY_PRUNE_SUCCESSFUL_JOB_RUNS",
    labelKa: "წარმატებული გაშვებების ისტორიის გასუფთავება (წინა თვეები)",
    // The 1st, just after midnight — i.e. as soon as the month has ended.
    cron: "5 0 1 * *",
    run: async () => ({ itemsAffected: await pruneSuccessfulJobRuns() }),
  },
  {
    key: "BIRTHDAY_EMAIL",
    labelKa: "დაბადების დღის მილოცვების გაგზავნა",
    // Noon, not the shared 03:00 slot — nobody wants a birthday email at
    // 3am, unlike the other jobs here, which are invisible maintenance
    // (prune/rate-fetch) that nobody's waiting on.
    cron: "0 12 * * *",
    run: async () => {
      const { sentCount, skipped } = await sendBirthdayEmails();
      return { itemsAffected: sentCount, detail: { skipped: skipped ? "already sent today" : "no" } };
    },
  },
];
