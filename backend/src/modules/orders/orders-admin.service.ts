import { ApiError } from "../../lib/ApiError.js";
import type { EmailTemplateKey } from "../../generated/prisma/index.js";
import { lookupsRepository } from "../lookups/lookups.repository.js";
import { getLookupDelegate } from "../lookups/lookups.registry.js";
import { orderStatusesRepository } from "../order-statuses/order-statuses.repository.js";
import {
  processOrderFinaPush,
  resolveOrderFinaPush,
  retryOrderFinaPush,
} from "../fina-sync/fina-sync.service.js";
import type { ResolveFinaPushInput } from "./orders.schema.js";
import { sendEmailTemplate } from "../email-templates/email-templates.service.js";
import { ordersRepository } from "./orders.repository.js";
import {
  toOrderResponse,
  toAdminOrderExtras,
  resolveSoldStatusId,
  resolveAvailableStatusId,
  resolveInitialOrderStatusId,
  getStockVerificationDeadline,
} from "./orders.service.js";
import { getAnyOrder } from "./orders-query.service.js";
import { getCompanyInfo } from "../company-info/company-info.service.js";
import { stockNotificationsRepository } from "../stock-notifications/stock-notifications.repository.js";
import { logger } from "../../lib/logger.js";

// Status-transition/FINA-retry half of the admin order surface — split out
// of orders.service.ts (which keeps the checkout/placement flow and the
// mapper/status-resolution helpers this file imports). See
// orders-query.service.ts for the list/get/reorder half.

type OrderRow = NonNullable<Awaited<ReturnType<typeof ordersRepository.findById>>>;

// Only the statuses a customer would actually want a notification about —
// PENDING (the starting status, already covered by the ORDER_PLACED email)
// and any custom status an admin later adds via General Classifiers simply
// don't send anything.
const STATUS_KEY_TO_EMAIL_TEMPLATE: Partial<Record<string, EmailTemplateKey>> = {
  CONFIRMED: "ORDER_CONFIRMED",
  SHIPPED: "ORDER_SHIPPED",
  READY_FOR_PICKUP: "ORDER_READY_FOR_PICKUP",
  DELIVERED: "ORDER_DELIVERED",
  CANCELLED: "ORDER_CANCELLED",
};

async function toOrderStatusUpdateResponse(order: OrderRow) {
  return {
    ...toOrderResponse(order),
    buyer: order.user,
    riskFlags: order.riskFlags.map((flag) => ({
      type: flag.type,
      detail: flag.detail,
      createdAt: flag.createdAt,
    })),
    ...toAdminOrderExtras(order),
    finaSyncStatus: order.finaSyncStatus,
    finaOutOperationId: order.finaOutOperationId,
    finaLastError: order.finaLastError,
    finaPushUncertain: order.finaPushUncertain,
    stockVerificationDeadline: await getStockVerificationDeadline(order),
  };
}

// Forward-only order lifecycle. The four system statuses have a fixed
// order; an order may only move to a system status it has NEVER reached
// before (judged from its whole status history, not just the current
// status — so a detour through a custom status can't be used to step back
// either). Without this, any jump was allowed (DELIVERED → PENDING,
// SHIPPED → CONFIRMED → SHIPPED, …), which re-sent the customer's status
// emails and restarted the return window (order-requests.service.ts reads
// the latest DELIVERED entry).
//
// DELIVERED is final, cancellation included: cancelling restocks the items
// and pushes a FINA return, which is wrong for goods the customer has. A
// physical return after delivery is booked at the shop in FINA, and the
// FINA stock sync carries it to the site's stock.
//
// Custom statuses (added in General Classifiers) carry no rank: allowed
// any time before DELIVERED, and they never send email.
const STATUS_RANK: Partial<Record<string, number>> = {
  PENDING: 0,
  CONFIRMED: 1,
  // The same step for the two delivery methods — an order only ever takes
  // the one matching its method (see assertStatusMatchesDeliveryMethod).
  SHIPPED: 2,
  READY_FOR_PICKUP: 2,
  DELIVERED: 3,
};

// "Out for delivery" only makes sense for a courier order, "ready for
// pickup" only for a pickup one — each also sends its own customer email.
function assertStatusMatchesDeliveryMethod(existing: OrderRow, targetKey: string) {
  if (targetKey === "SHIPPED" && existing.deliveryMethod !== "COURIER") {
    throw new ApiError(400, "„კურიერთანაა“ მხოლოდ კურიერით მიწოდების შეკვეთაზეა შესაძლებელი — აირჩიეთ „მზადაა გასატანად“", "ORDER_STATUS_DELIVERY_MISMATCH");
  }
  if (targetKey === "READY_FOR_PICKUP" && existing.deliveryMethod !== "PICKUP") {
    throw new ApiError(400, "„მზადაა გასატანად“ მხოლოდ მაღაზიიდან გატანის შეკვეთაზეა შესაძლებელი", "ORDER_STATUS_DELIVERY_MISMATCH");
  }
}

function assertStatusTransitionAllowed(existing: OrderRow, targetKey: string) {
  const reachedKeys = new Set([existing.status.key, ...existing.statusHistory.map((entry) => entry.status.key)]);

  if (reachedKeys.has("DELIVERED")) {
    throw new ApiError(
      400,
      "მიწოდებული შეკვეთის სტატუსის შეცვლა შეუძლებელია — დაბრუნება FINA-ში აღირიცხება",
      "ORDER_ALREADY_DELIVERED",
    );
  }

  const targetRank = STATUS_RANK[targetKey];
  if (targetRank == null) return; // CANCELLED or a custom status

  const highestReached = Math.max(-1, ...[...reachedKeys].map((key) => STATUS_RANK[key] ?? -1));
  if (targetRank <= highestReached) {
    throw new ApiError(
      400,
      "შეკვეთის სტატუსის უკან დაბრუნება შეუძლებელია — შეკვეთა ამ ეტაპს უკვე გაცდა",
      "ORDER_STATUS_BACKWARD",
    );
  }
}

export async function updateOrderStatus(
  id: number,
  statusId: number,
  cancellationReasonId?: number,
  cancellationNote?: string,
  changedByUserId: number | null = null,
  // Optional, entered together with the move to SHIPPED (it goes into that
  // email); editable later via setOrderTrackingNumber.
  trackingNumber?: string,
  // Cancelling as "not on the shelf" (last-unit check): the order lines
  // staff couldn't find. Requires the OUT_OF_STOCK reason; those lines'
  // stock is NOT restored (it doesn't exist) and the customer gets the
  // ORDER_OUT_OF_STOCK email instead of the plain cancellation one.
  missingOrderItemIds: number[] = [],
) {
  const status = await orderStatusesRepository.findById(statusId);
  if (!status) {
    throw new ApiError(400, "მითითებული სტატუსი არ არსებობს");
  }

  const isCancelling = status.key === "CANCELLED";
  if (isCancelling && cancellationReasonId == null) {
    throw new ApiError(400, "შეკვეთის გაუქმებისას მიზეზის მითითება საჭიროა");
  }
  let reasonKey: string | null = null;
  if (isCancelling) {
    const reason = await lookupsRepository.findById(
      getLookupDelegate("cancellation-reasons"),
      cancellationReasonId!,
    );
    if (!reason) {
      throw new ApiError(400, "მითითებული მიზეზი ვერ მოიძებნა");
    }
    reasonKey = (reason as { key?: string }).key ?? null;
  }
  if (missingOrderItemIds.length > 0 && (!isCancelling || reasonKey !== "OUT_OF_STOCK")) {
    throw new ApiError(400, "„არ არის მარაგში“ მხოლოდ „მარაგი ამოიწურა“ მიზეზით გაუქმებისას შეიძლება მიეთითოს");
  }

  const existing = await ordersRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "შეკვეთა ვერ მოიძებნა");
  }

  // CANCELLED is a terminal state — un-cancelling used to be allowed (moving
  // a CANCELLED order to any other status, re-decrementing the stock this
  // same function had just restored), but that path never re-synced the
  // reversal to FINA: pushOrderReturn had already set finaSyncStatus to
  // SYNCED when the order was cancelled, un-cancelling never pushed a fresh
  // sale, and the manual "retry FINA sync" button now refuses to touch an
  // already-SYNCED order — so an un-cancelled order's FINA record was
  // permanently stuck showing it as returned/inactive with no way to fix it
  // short of direct DB access. Simplest correct fix: cancellation is
  // final. A customer who wants the same order again uses reorderOrder
  // (POST /orders/me/:id/reorder) to place a genuinely new order instead.
  if (existing.status.key === "CANCELLED") {
    throw new ApiError(
      400,
      "გაუქმებული შეკვეთის სტატუსის შეცვლა შეუძლებელია — მომხმარებელს შეუძლია იგივე შეკვეთა თავიდან გააკეთოს",
      "ORDER_ALREADY_CANCELLED",
    );
  }

  // Re-submitting the status the order is already at is a no-op. Without
  // this, it isn't actually harmless: updateStatus's compare-and-swap below
  // guards against a *concurrent* change landing between two calls, but it
  // can't catch this case at all — expectedCurrentStatusId is `existing`'s
  // own statusId, freshly read a few lines above, so when the caller asks to
  // "change" it to that same value the CAS trivially matches itself. Two
  // admin tabs open on the same order (second tab still shows the pre-change
  // status and independently submits the status it thinks is "new"), or a
  // plain client retry of this non-idempotent endpoint, would otherwise fall
  // through to the unconditional email send below and re-notify the customer
  // (e.g. a second "your order has shipped" email).
  if (existing.statusId === statusId) {
    return toOrderStatusUpdateResponse(existing);
  }

  assertStatusTransitionAllowed(existing, status.key);
  assertStatusMatchesDeliveryMethod(existing, status.key);

  const missingIds = new Set(missingOrderItemIds);
  if ([...missingIds].some((itemId) => !existing.items.some((item) => item.id === itemId))) {
    throw new ApiError(400, "მითითებული პოზიცია ამ შეკვეთას არ ეკუთვნის");
  }
  // Moving a last-unit order forward = staff found it on the shelf.
  const verifiesStock = !isCancelling && existing.needsStockVerification && existing.stockVerifiedAt == null;

  // Cancelling restores the stock placeOrder originally decremented. No
  // other transition (e.g. CONFIRMED -> SHIPPED) ever touches stock.
  let stockAdjustment: Parameters<typeof ordersRepository.updateStatus>[3];
  if (isCancelling) {
    const [soldStatusId, availableStatusId] = await Promise.all([
      resolveSoldStatusId(),
      resolveAvailableStatusId(),
    ]);
    stockAdjustment = {
      direction: "RESTORE",
      items: existing.items.filter((item) => !missingIds.has(item.id)).map((item) => ({
        productVariantId: item.productVariantId,
        vehicleListingId: item.vehicleListingId,
        quantity: item.quantity,
        itemNameKa: item.itemNameKa,
      })),
      soldStatusId,
      availableStatusId,
      // Anything other than NOT_APPLICABLE means this order is (or was meant
      // to be) in FINA: SYNCED needs the return; PENDING/FAILED (sale never
      // confirmed) resolve to NOT_APPLICABLE at push time, since a return
      // with no recorded sale is skipped.
      queueFinaReturn: existing.finaSyncStatus !== "NOT_APPLICABLE",
      missingOrderItemIds: [...missingIds],
      heldItems: existing.items.flatMap((item) =>
        missingIds.has(item.id) && item.productVariantId != null
          ? [{ productVariantId: item.productVariantId, quantity: item.quantity }]
          : [],
      ),
    };
  }

  const order = await ordersRepository.updateStatus(
    id,
    statusId,
    {
      cancellationReasonId: isCancelling ? cancellationReasonId! : null,
      cancellationNote: isCancelling ? (cancellationNote ?? null) : null,
      ...(status.key === "SHIPPED" && trackingNumber ? { trackingNumber } : {}),
      ...(verifiesStock ? { stockVerifiedAt: new Date() } : {}),
    },
    stockAdjustment,
    existing.statusId,
    changedByUserId,
  );

  // Cancelling (the only stock-adjusting transition now that un-cancelling
  // is disallowed above) mirrors into FINA as a return — queued as PENDING
  // by updateStatus above, attempted right away here. Never throws; the
  // PENDING sweep retries whatever this attempt can't finish.
  if (stockAdjustment?.queueFinaReturn) {
    await processOrderFinaPush(existing.id);
  }

  const missingItems = existing.items.filter((item) => missingIds.has(item.id));
  if (missingItems.length > 0) {
    await notifyOutOfStock(order, missingItems);
    return toOrderStatusUpdateResponse(order);
  }

  const templateKey = STATUS_KEY_TO_EMAIL_TEMPLATE[status.key];
  if (templateKey) {
    const shopAddress =
      templateKey === "ORDER_READY_FOR_PICKUP"
        ? await getCompanyInfo()
            .then((info) => [info.city?.nameKa, info.street].filter(Boolean).join(", ") || "—")
            .catch(() => "—")
        : "—";
    await sendEmailTemplate(templateKey, order.user.email, {
      customerName: `${order.user.firstName} ${order.user.lastName}`.trim(),
      orderCode: order.orderCode,
      total: Number(order.total).toFixed(2),
      trackingNumber: order.trackingNumber ?? "—",
      shopAddress,
    });
  }

  return toOrderStatusUpdateResponse(order);
}

// "Checked the shelf, it isn't there": tells the customer (apology, money
// not taken / given back) and signs them up for the back-in-stock email for
// each missing product variant, so they hear when it's back.
async function notifyOutOfStock(order: OrderRow, missingItems: OrderRow["items"]) {
  const email = order.user.email.toLowerCase();
  for (const item of missingItems) {
    if (item.productVariantId == null) continue;
    await stockNotificationsRepository
      .upsert(item.productVariantId, email, "ka")
      .catch((err: unknown) => logger.error({ err, orderId: order.id }, "back-in-stock auto-subscribe failed"));
  }
  await sendEmailTemplate("ORDER_OUT_OF_STOCK", order.user.email, {
    customerName: `${order.user.firstName} ${order.user.lastName}`.trim(),
    orderCode: order.orderCode,
    total: Number(order.total).toFixed(2),
    missingItems: missingItems.map((item) => item.itemNameKa).join(", "),
  });
}

// Staff edit of a COURIER order's tracking number (null clears it). Not
// emailed — the "shipped" email carries it when entered with that status.
export async function setOrderTrackingNumber(orderId: number, trackingNumber: string | null) {
  const order = await ordersRepository.findById(orderId);
  if (!order) {
    throw new ApiError(404, "შეკვეთა ვერ მოიძებნა");
  }
  if (order.deliveryMethod !== "COURIER") {
    throw new ApiError(400, "თრექინგ ნომერი მხოლოდ კურიერით მიწოდების შეკვეთას აქვს");
  }
  await ordersRepository.setTrackingNumber(orderId, trackingNumber);
  return getAnyOrder(orderId);
}

// Admin-triggered manual retry (see fina-sync.service.ts's
// retryOrderFinaPush) — for an order whose finaSyncStatus is FAILED, or
// PENDING when the admin doesn't want to wait for the next sweep. Direction
// (sale vs. return) is derived from the order's own cancellation state
// inside the push, same as the automatic paths. A SYNCED order is refused
// (400), so a repeat click can't write a second real FINA document.
export async function retryOrderFinaSync(orderId: number) {
  const order = await ordersRepository.findById(orderId);
  if (!order) {
    throw new ApiError(404, "შეკვეთა ვერ მოიძებნა");
  }

  await retryOrderFinaPush(order.id);

  return getAnyOrder(orderId);
}

// The admin's "FINA-ში არის / არ არის" answer for an uncertain push (see
// fina-sync.service.ts's resolveOrderFinaPush). Returns the refreshed order.
export async function resolveOrderFinaSync(orderId: number, input: ResolveFinaPushInput) {
  await resolveOrderFinaPush(orderId, input);
  return getAnyOrder(orderId);
}

// Closes the loop left open when computeCheckoutTotals's live FINA check
// couldn't confirm this order at placeOrder time (see
// resolveInitialOrderStatusId in orders.service.ts) and it started life as
// PENDING: called after an admin's on-demand FINA stock re-check (see
// fina-sync.controller.ts's syncOrder) succeeds in reaching FINA for every
// one of this order's linked items. Returns null — a no-op — for any order
// that isn't currently PENDING, so re-checking an already-confirmed order
// never re-fires its ORDER_CONFIRMED email or overwrites a status an admin
// set by hand since.
export async function confirmOrderAfterFinaCheck(orderId: number) {
  const order = await ordersRepository.findById(orderId);
  if (!order || order.status.key !== "PENDING") return null;
  // A last-unit order waits for the shelf check — FINA saying "in stock"
  // is exactly what that check doesn't trust.
  if (order.needsStockVerification && order.stockVerifiedAt == null) return null;

  const confirmedStatusId = await resolveInitialOrderStatusId(true);
  return updateOrderStatus(orderId, confirmedStatusId);
}
