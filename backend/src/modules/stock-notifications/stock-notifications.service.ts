import { env } from "../../config/env.js";
import { ApiError } from "../../lib/ApiError.js";
import { logger } from "../../lib/logger.js";
import { isMailerConfigured } from "../../lib/mailer.js";
import { sendEmailTemplate } from "../email-templates/email-templates.service.js";
import { stockNotificationsRepository } from "./stock-notifications.repository.js";
import type { CreateStockNotificationInput } from "./stock-notifications.schema.js";

// Abuse caps on this anonymous form, on top of the per-IP limiter: one
// address can't wait on more than this many variants at once, and all new
// subscriptions together are capped per hour (a botnet can't fill the table
// or turn the shop's mailer into a spam cannon at the next restock).
const MAX_PENDING_PER_EMAIL = 20;
const GLOBAL_HOURLY_LIMIT = 300;
// A subscription that never fired is dropped after this long.
export const STOCK_NOTIFICATION_RETENTION_DAYS = 180;
// Per sweep (every 15 minutes, see server.ts).
const SWEEP_BATCH_SIZE = 200;

export async function subscribeToStockNotification(input: CreateStockNotificationInput) {
  const variant = await stockNotificationsRepository.findVariantForSubscription(input.productVariantId);
  if (!variant || !variant.isActive) {
    throw new ApiError(404, "პროდუქტი ვერ მოიძებნა", "PRODUCT_VARIANT_NOT_FOUND");
  }
  if (variant.stockQuantity > 0) {
    throw new ApiError(409, "პროდუქტი უკვე მარაგშია", "STOCK_NOTIFICATION_IN_STOCK");
  }

  const [pendingForEmail, lastHour] = await Promise.all([
    stockNotificationsRepository.countPendingForEmail(input.email),
    stockNotificationsRepository.countCreatedSince(new Date(Date.now() - 60 * 60 * 1000)),
  ]);
  if (pendingForEmail >= MAX_PENDING_PER_EMAIL) {
    throw new ApiError(429, "ამ ელფოსტით უკვე ბევრი შეტყობინებაა მოთხოვნილი", "STOCK_NOTIFICATION_LIMIT");
  }
  if (lastHour >= GLOBAL_HOURLY_LIMIT) {
    logger.warn({ lastHour }, "Stock notification hourly cap reached");
    throw new ApiError(429, "Too many requests, please try again later", "TOO_MANY_REQUESTS");
  }

  await stockNotificationsRepository.upsert(variant.id, input.email, input.locale);
}

type Localized = { nameKa: string; nameEn: string; nameRu: string };
function pick(value: Localized, locale: string) {
  return (locale === "en" ? value.nameEn : locale === "ru" ? value.nameRu : value.nameKa) || value.nameKa;
}

// The sweep: email every subscriber whose variant is in stock again, then
// delete their row (a row is removed only after its email went out — a
// failed send is retried by the next sweep). Also drops subscriptions older
// than STOCK_NOTIFICATION_RETENTION_DAYS. Skipped entirely while no mailer
// is configured (rows wait instead of being consumed unsent).
export async function sendDueStockNotifications(): Promise<{ sent: number; failed: number; expired: number }> {
  const expired = (
    await stockNotificationsRepository.deleteOlderThan(
      new Date(Date.now() - STOCK_NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000),
    )
  ).count;
  if (!isMailerConfigured()) return { sent: 0, failed: 0, expired };

  const due = await stockNotificationsRepository.findDue(SWEEP_BATCH_SIZE);
  let sent = 0;
  let failed = 0;
  for (const row of due) {
    const { product, size, color } = row.productVariant;
    const variantLabel = [size ? pick(size, row.locale) : null, color ? pick(color, row.locale) : null]
      .filter(Boolean)
      .join(", ");
    const productName = variantLabel ? `${pick(product, row.locale)} (${variantLabel})` : pick(product, row.locale);
    const productUrl = `${env.FRONTEND_ORIGIN}/${row.locale}/${product.category.slug}/${product.slug}`;
    try {
      await sendEmailTemplate("BACK_IN_STOCK", row.email, { productName, productUrl }, {
        locale: row.locale,
        throwOnError: true,
      });
      await stockNotificationsRepository.delete(row.id);
      sent += 1;
    } catch {
      // Logged by sendEmailTemplate; the row stays for the next sweep.
      failed += 1;
    }
  }
  if (sent > 0 || failed > 0 || expired > 0) {
    logger.info({ sent, failed, expired }, "Back-in-stock notification sweep");
  }
  return { sent, failed, expired };
}
