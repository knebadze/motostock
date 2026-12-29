import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { logger } from "../../lib/logger.js";
import {
  isWhatsAppCloudApiConfigured,
  normalizePhoneForWhatsApp,
  sendWhatsAppTextMessage,
} from "../../lib/whatsapp-cloud-api.js";
import { sendEmailTemplate } from "../email-templates/email-templates.service.js";
import {
  getAdminNotificationEmail,
  getOrderStockVerificationHours,
  getWhatsAppSupportPhoneNumber,
} from "../settings/settings.service.js";
import { ordersRepository } from "./orders.repository.js";

// Per sweep — the rest wait for the next one (every 15 minutes).
const SWEEP_BATCH_SIZE = 100;

// Last-unit check deadline (see Order.needsStockVerification): an order
// still unconfirmed `orderStockVerificationHours` after it was placed is
// NOT cancelled — staff are alerted once, on every channel there is (the
// admin notification email, WhatsApp to the support number; the admin
// dashboard and order list show it as overdue on their own). The order
// stays PENDING until someone confirms it or marks it out of stock. Run
// from server.ts's 15-minute sweep.
export async function alertOverdueStockVerifications(): Promise<number> {
  const hours = await getOrderStockVerificationHours();
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
  const due = await ordersRepository.findOverdueStockVerifications(cutoff, SWEEP_BATCH_SIZE);
  if (due.length === 0) return 0;

  const [adminEmail, supportPhone] = await Promise.all([
    getAdminNotificationEmail(),
    getWhatsAppSupportPhoneNumber(),
  ]);
  const whatsAppTo = supportPhone && isWhatsAppCloudApiConfigured() ? normalizePhoneForWhatsApp(supportPhone) : null;
  if (!adminEmail && !whatsAppTo) {
    logger.warn(
      { count: due.length },
      "Overdue stock verification: no admin email or WhatsApp number configured — shown in the admin panel only",
    );
  }
  const ordersUrl = `${env.FRONTEND_ORIGIN}/admin/orders?verify=1`;

  let alerted = 0;
  for (const order of due) {
    // Claim first — a second instance / overlapping sweep can't alert twice.
    const claim = await prisma.order.updateMany({
      where: { id: order.id, stockVerificationAlertedAt: null },
      data: { stockVerificationAlertedAt: new Date() },
    });
    if (claim.count === 0) continue;

    const customerName = `${order.user.firstName} ${order.user.lastName}`.trim();
    const items = order.items.map((item) => item.itemNameKa).join(", ") || "—";
    if (adminEmail) {
      await sendEmailTemplate("STOCK_VERIFICATION_OVERDUE_ADMIN", adminEmail, {
        orderCode: order.orderCode,
        customerName,
        phone: order.user.phone ?? "—",
        total: Number(order.total).toFixed(2),
        items,
        hours: String(hours),
        ordersUrl,
      }).catch((err: unknown) => logger.error({ err, orderId: order.id }, "STOCK_VERIFICATION_OVERDUE_ADMIN email failed"));
    }
    if (whatsAppTo) {
      await sendWhatsAppTextMessage(
        whatsAppTo,
        `⚠️ შეკვეთა #${order.orderCode} ${hours} საათია მარაგის გადამოწმებას ელოდება.\n` +
          `ნივთი: ${items}\nმომხმარებელი: ${customerName}\n` +
          `შეამოწმეთ თარო და დაადასტურეთ ან მონიშნეთ „არ არის მარაგში": ${ordersUrl}`,
      ).catch((err: unknown) => logger.error({ err, orderId: order.id }, "Overdue stock verification WhatsApp failed"));
    }
    alerted++;
  }
  if (alerted > 0) logger.info({ alerted }, "Stock verification sweep alerted staff about overdue orders");
  return alerted;
}
