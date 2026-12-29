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

const ORDERS_TO_VERIFY_URL = () => `${env.FRONTEND_ORIGIN}/admin/orders?verify=1`;

type ShopStaffChannels = { adminEmail: string | null; whatsAppTo: string | null };

// Where shop staff are reached: the admin notification email (Settings) and
// the WhatsApp support number (only when the Cloud API is configured).
async function resolveShopStaffChannels(): Promise<ShopStaffChannels> {
  const [adminEmail, supportPhone] = await Promise.all([
    getAdminNotificationEmail(),
    getWhatsAppSupportPhoneNumber(),
  ]);
  const whatsAppTo = supportPhone && isWhatsAppCloudApiConfigured() ? normalizePhoneForWhatsApp(supportPhone) : null;
  return { adminEmail, whatsAppTo };
}

// Best-effort on both channels — failures are logged, never thrown.
async function notifyShopStaff(
  channels: ShopStaffChannels,
  orderId: number,
  email: { key: "STOCK_VERIFICATION_OVERDUE_ADMIN" | "LAST_UNIT_ORDER_ADMIN"; vars: Record<string, string> },
  whatsAppText: string,
) {
  if (channels.adminEmail) {
    await sendEmailTemplate(email.key, channels.adminEmail, email.vars).catch((err: unknown) =>
      logger.error({ err, orderId }, `${email.key} email failed`),
    );
  }
  if (channels.whatsAppTo) {
    await sendWhatsAppTextMessage(channels.whatsAppTo, whatsAppText).catch((err: unknown) =>
      logger.error({ err, orderId }, `${email.key} WhatsApp failed`),
    );
  }
}

// Fired right after a last-unit order is placed (orders.service.ts's
// placeOrder, detached): the register may not know about the web sale until
// its own FINA sync, so staff are told at once to set the unit aside before
// someone buys it in the shop.
export async function alertLastUnitOrderPlaced(order: {
  id: number;
  orderCode: string;
  total: unknown;
  deliveryMethod: string;
  user: { firstName: string; lastName: string; phone?: string | null };
  items: { itemNameKa: string; quantity: number; lastUnitAtOrder: boolean }[];
}) {
  const channels = await resolveShopStaffChannels();
  if (!channels.adminEmail && !channels.whatsAppTo) {
    logger.warn({ orderId: order.id }, "Last-unit order: no admin email or WhatsApp number configured");
    return;
  }
  const items =
    order.items
      .filter((item) => item.lastUnitAtOrder)
      .map((item) => `${item.itemNameKa} (${item.quantity} ც.)`)
      .join(", ") || "—";
  const customerName = `${order.user.firstName} ${order.user.lastName}`.trim();
  const delivery = order.deliveryMethod === "PICKUP" ? "მაღაზიიდან გატანა" : "კურიერით მიწოდება";
  const ordersUrl = ORDERS_TO_VERIFY_URL();
  await notifyShopStaff(
    channels,
    order.id,
    {
      key: "LAST_UNIT_ORDER_ADMIN",
      vars: {
        orderCode: order.orderCode,
        customerName,
        phone: order.user.phone ?? "—",
        total: Number(order.total).toFixed(2),
        items,
        delivery,
        ordersUrl,
      },
    },
    `🛒 საიტზე გაიყიდა ბოლო ცალი — გადადეთ თაროდან!\n` +
      `ნივთი: ${items}\nშეკვეთა #${order.orderCode} (${delivery})\nმომხმარებელი: ${customerName}\n` +
      `შემდეგ დაადასტურეთ ადმინ პანელში: ${ordersUrl}`,
  );
}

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

  const channels = await resolveShopStaffChannels();
  if (!channels.adminEmail && !channels.whatsAppTo) {
    logger.warn(
      { count: due.length },
      "Overdue stock verification: no admin email or WhatsApp number configured — shown in the admin panel only",
    );
  }
  const ordersUrl = ORDERS_TO_VERIFY_URL();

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
    await notifyShopStaff(
      channels,
      order.id,
      {
        key: "STOCK_VERIFICATION_OVERDUE_ADMIN",
        vars: {
          orderCode: order.orderCode,
          customerName,
          phone: order.user.phone ?? "—",
          total: Number(order.total).toFixed(2),
          items,
          hours: String(hours),
          ordersUrl,
        },
      },
      `⚠️ შეკვეთა #${order.orderCode} ${hours} საათია მარაგის გადამოწმებას ელოდება.\n` +
        `ნივთი: ${items}\nმომხმარებელი: ${customerName}\n` +
        `შეამოწმეთ თარო და დაადასტურეთ ან მონიშნეთ „არ არის მარაგში": ${ordersUrl}`,
    );
    alerted++;
  }
  if (alerted > 0) logger.info({ alerted }, "Stock verification sweep alerted staff about overdue orders");
  return alerted;
}
