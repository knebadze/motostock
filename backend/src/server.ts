import "./instrument.js";
import cron, { type ScheduledTask } from "node-cron";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { logger } from "./lib/logger.js";
import { onLoggedError } from "./lib/error-hooks.js";
import { captureLoggedError, flushSentry } from "./lib/sentry.js";
import {
  isFinaConfigured,
  processDueFinaOrderPushes,
  runSync,
} from "./modules/fina-sync/fina-sync.service.js";
import {
  getFinaOrderPushRetryIntervalMinutes,
  getFinaSyncIntervalMinutes,
} from "./modules/settings/settings.service.js";
import { FINA_SYNC_DEFAULTS } from "./modules/settings/constants/index.js";
import {
  DEFAULT_JOB_CRON,
  JOB_DEFINITIONS,
  previousCronRun,
} from "./modules/scheduled-jobs/scheduled-jobs.registry.js";
import { scheduledJobsRepository } from "./modules/scheduled-jobs/scheduled-jobs.repository.js";
import {
  runScheduledJob,
  SCHEDULED_JOB_ALREADY_RUNNING,
} from "./modules/scheduled-jobs/scheduled-jobs.service.js";
import { ApiError } from "./lib/ApiError.js";
import { sendDueStockNotifications } from "./modules/stock-notifications/stock-notifications.service.js";
import { alertOverdueStockVerifications } from "./modules/orders/stock-verification.service.js";
import { recoverInterruptedCampaignSends } from "./modules/newsletter-campaigns/newsletter-campaigns.service.js";

// Every logger.error(...) (the same calls that fill the admin ErrorLog) also
// goes to Sentry — a no-op unless SENTRY_DSN is set and the admin toggle is
// on (see lib/sentry.ts).
onLoggedError(captureLoggedError);

const server = app.listen(env.PORT, () => {
  logger.info(`Server listening on http://localhost:${env.PORT}`);
});

// A newsletter send cut off by the previous shutdown would otherwise stay
// "SENDING" forever (undeletable, unsendable).
recoverInterruptedCampaignSends().catch((err: unknown) =>
  logger.error({ err }, "Failed to recover interrupted newsletter campaign sends"),
);

// Self-rescheduling (setTimeout, not setInterval) so an admin changing the
// interval in Settings takes effect from the *next* run onward, without
// needing a server restart — a fixed setInterval would freeze whatever
// value was live at boot.
let finaSyncTimer: NodeJS.Timeout | undefined;
let finaSyncStopped = false;
if (isFinaConfigured()) {
  const scheduleNext = () => {
    if (finaSyncStopped) return;
    getFinaSyncIntervalMinutes()
      .then((minutes) => {
        if (finaSyncStopped) return;
        finaSyncTimer = setTimeout(() => {
          runSync("SCHEDULED")
            .catch((err: unknown) => logger.error({ err }, "Scheduled FINA sync failed"))
            .finally(scheduleNext);
        }, minutes * 60_000);
      })
      .catch((err: unknown) => {
        // Never let one failed settings read stop the schedule for good —
        // retry on the default interval.
        logger.error({ err }, "Failed to read FINA sync interval setting — using the default");
        if (finaSyncStopped) return;
        finaSyncTimer = setTimeout(() => {
          runSync("SCHEDULED")
            .catch((syncErr: unknown) => logger.error({ err: syncErr }, "Scheduled FINA sync failed"))
            .finally(scheduleNext);
        }, FINA_SYNC_DEFAULTS.intervalMinutes * 60_000);
      });
  };
  scheduleNext();
  logger.info("FINA scheduled sync enabled (interval configurable in Settings)");
}

// FINA order-push outbox sweep — retries orders left PENDING (a failed push,
// or one cut off by a restart between commit and the FINA call). Same
// self-rescheduling setTimeout pattern as the stock sync above, so the
// admin's interval change (Settings → FINA) applies from the next run. The
// first run comes shortly after boot rather than a full interval later: a
// redeploy is exactly when a push is most likely to have been cut off.
const FINA_ORDER_PUSH_FIRST_RUN_DELAY_MS = 30_000;
let finaOrderPushTimer: NodeJS.Timeout | undefined;
if (isFinaConfigured()) {
  const runAndScheduleNext = () => {
    if (finaSyncStopped) return;
    processDueFinaOrderPushes()
      .catch((err: unknown) => logger.error({ err }, "FINA order-push sweep failed"))
      .finally(() => {
        if (finaSyncStopped) return;
        getFinaOrderPushRetryIntervalMinutes()
          .then((minutes) => {
            if (finaSyncStopped) return;
            finaOrderPushTimer = setTimeout(runAndScheduleNext, minutes * 60_000);
          })
          .catch((err: unknown) => {
            // Same as the stock sync above: fall back to the default rather
            // than silently ending the sweep until the next restart.
            logger.error({ err }, "Failed to read FINA order-push retry interval setting — using the default");
            if (finaSyncStopped) return;
            finaOrderPushTimer = setTimeout(
              runAndScheduleNext,
              FINA_SYNC_DEFAULTS.orderPushRetryIntervalMinutes * 60_000,
            );
          });
      });
  };
  finaOrderPushTimer = setTimeout(runAndScheduleNext, FINA_ORDER_PUSH_FIRST_RUN_DELAY_MS);
}

// Bounds the growth of every table with no other retention policy
// (VisitorPresence/VisitorVisit, Session/PasswordResetToken/
// EmailVerificationToken, guest-owned ProductView/VehicleListingView rows,
// orphaned rich-text images — see scheduled-jobs.registry.ts for the actual
// prune functions) — daily is plenty, none of them need pruning more
// precisely than that. Real wall-clock cron (Tbilisi time, per-job — see
// each JobDefinition's own `cron` field, defaulting to DEFAULT_JOB_CRON's
// 03:00) instead of a plain `setInterval`, which only ever counted 24h from
// whenever this process happened to boot — during frequent redeploys that
// interval effectively never fired, and even when it did it could land at
// any hour. Each run is persisted via scheduled-jobs' RUNNING->SUCCESS/
// FAILED history (see the admin "ავტომატური დავალებები" page) instead of
// only logging on failure. `noOverlap` skips a cron tick if the previous run
// of the *same* job is still in flight — no separate lock needed, this is a
// single-instance deployment (see docker-compose.yml) and every job here is
// either a pure cutoff-based delete or an idempotent daily fetch/send, with
// no correctness risk from a stray concurrent run, unlike FINA sync's stock
// mutations above. `unref` matches the old `dailyPruneTimer.unref()` — these
// tasks must never keep the process alive on their own.
function runDailyScheduledJob(key: (typeof JOB_DEFINITIONS)[number]["key"]) {
  runScheduledJob(key, "SCHEDULED", null).catch((err: unknown) => {
    // Another run of the same job is in progress (e.g. an admin's "run
    // now") — expected, not an error; a warning keeps it out of ErrorLog/Sentry.
    if (err instanceof ApiError && err.code === SCHEDULED_JOB_ALREADY_RUNNING) {
      logger.warn({ jobKey: key }, "Scheduled job skipped — already running");
      return;
    }
    logger.error({ err, jobKey: key }, "Scheduled job failed");
  });
}
// Catch-up on boot: a job whose latest scheduled time passed while the
// server was down (or whose run then failed) — i.e. no successful run since
// that time — runs once now. Every boot used to run ALL jobs, so each
// deploy/restart repeated them: extra pruning load, a repeated exchange-rate
// fetch, and the monthly job every time instead of monthly. A job that did
// run on schedule now just waits for its next cron tick.
async function runMissedScheduledJobs() {
  const lastSuccess = await scheduledJobsRepository.findLastSuccessPerJob();
  for (const job of JOB_DEFINITIONS) {
    const due = previousCronRun(job.cron ?? DEFAULT_JOB_CRON);
    const last = lastSuccess.get(job.key);
    if (due && (!last || last < due)) runDailyScheduledJob(job.key);
  }
}
runMissedScheduledJobs().catch((err: unknown) => {
  logger.error({ err }, "Boot-time scheduled job catch-up failed");
});
const dailyScheduledJobCronTasks: ScheduledTask[] = JOB_DEFINITIONS.map((job) =>
  cron.schedule(job.cron ?? DEFAULT_JOB_CRON, () => runDailyScheduledJob(job.key), {
    timezone: "Asia/Tbilisi",
    noOverlap: true,
    unref: true,
  }),
);

// Every 15 minutes: back-in-stock alerts (email whoever is waiting on a
// variant that has stock again — FINA sync, an admin edit, a cancelled
// order, whatever brought it back), then the last-unit check's timeout
// (alert staff about orders they didn't confirm in time — Settings
// orderStockVerificationHours). Not registry jobs: those are daily/monthly.
const stockNotificationCronTask = cron.schedule(
  "*/15 * * * *",
  async () => {
    await alertOverdueStockVerifications().catch((err: unknown) =>
      logger.error({ err }, "Stock verification sweep failed"),
    );
    await sendDueStockNotifications().catch((err: unknown) =>
      logger.error({ err }, "Back-in-stock notification sweep failed"),
    );
  },
  { timezone: "Asia/Tbilisi", noOverlap: true, unref: true },
);

// Docker Compose sends SIGTERM (then SIGKILL after its ~10s grace period) on
// every `stop`/`restart`/recreate — i.e. on every deploy, not just a rare
// crash. Without this, Node's default SIGTERM behavior is to exit
// immediately: any in-flight request (e.g. a customer mid-checkout) has its
// connection cut, and the DB pool is torn down rather than drained. The
// force-exit fallback below is set under Compose's default grace period so
// this always finishes cleanly on its own rather than getting SIGKILLed.
let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received, shutting down gracefully`);

  finaSyncStopped = true;
  if (finaSyncTimer) clearTimeout(finaSyncTimer);
  if (finaOrderPushTimer) clearTimeout(finaOrderPushTimer);
  dailyScheduledJobCronTasks.forEach((task) => task.stop());
  stockNotificationCronTask.stop();

  const forceExit = setTimeout(() => {
    logger.error("Graceful shutdown timed out, forcing exit");
    process.exit(1);
  }, 8_000);
  forceExit.unref();

  // Stops accepting new connections; existing in-flight requests finish
  // naturally and this callback only fires once they've all completed.
  server.close(async (err) => {
    if (err) logger.error({ err }, "Error while closing HTTP server");
    try {
      await prisma.$disconnect();
    } catch (disconnectErr) {
      logger.error({ err: disconnectErr }, "Error while disconnecting Prisma");
    }
    await flushSentry(2_000);
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Without these, an unhandled rejection anywhere (a fire-and-forget
// `.catch()` missing on some future code path — every existing one in this
// codebase already has one, see the daily-prune calls above) or a genuinely
// uncaught synchronous throw crashed the whole process with nothing beyond
// Node's raw default stderr dump — no structured log entry, and none of the
// graceful-drain care the SIGTERM/SIGINT path above already gets. Node's
// own guidance is that it's not safe to resume normal operation after
// `uncaughtException` (the process may be in a genuinely broken state), so
// this reuses the SAME `shutdown()` path rather than trying to keep serving
// requests — bounded by its existing 8s forceExit fallback either way, so
// this can never hang the process open indefinitely.
process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
  shutdown("unhandledRejection");
});
process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception");
  shutdown("uncaughtException");
});
