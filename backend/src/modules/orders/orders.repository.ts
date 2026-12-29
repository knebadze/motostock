import { ApiError } from "../../lib/ApiError.js";
import { prisma } from "../../config/prisma.js";
import { startOfDayTbilisi, endOfDayTbilisi } from "../../lib/tbilisi-dates.js";
import { LISTING_AVAILABLE_STATUS_KEY } from "../vehicle-listing/vehicle-listing-availability.js";
import type {
  CartItemType,
  FinaOrderSyncStatus,
  OrderDeliverySpeed,
  OrderDeliveryMethod,
  OrderPaymentMethod,
  PaymentStatus,
  Prisma,
} from "../../generated/prisma/index.js";

// createdAt included for fraud.service.ts's NEW_ACCOUNT_HIGH_VALUE check
// (account age at order time) — harmless to also carry on the admin views
// that reuse this select.
const buyerSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  createdAt: true,
} as const;

// Also used by the admin single-order detail lookup (see orders.service.ts's
// getAnyOrder) — the customer-facing toOrderResponse simply never reads
// `order.user`, so including it here is harmless for that path.
const orderItemsInclude = {
  items: { orderBy: { id: "asc" } },
  status: true,
  bank: true,
  cancellationReason: true,
  user: { select: buyerSelect },
  riskFlags: { orderBy: { createdAt: "desc" } },
  // Timeline (oldest first) — changedBy is only shown on the admin side.
  statusHistory: {
    orderBy: { createdAt: "asc" },
    include: { status: true, changedBy: { select: { firstName: true, lastName: true } } },
  },
  requests: { orderBy: { createdAt: "desc" } },
} as const;

// Advisory-lock namespace for the promo-code usage-limit recheck below —
// paired with a promo code's own id as the second key, so locking one code
// never blocks checkouts using a different one (or no code at all). Same
// technique as fina-sync.service.ts's FINA_SYNC_LOCK_KEY, arbitrary/unique
// to this lock's purpose.
const PROMO_CODE_LOCK_NAMESPACE = 604710823;

function buildAdminWhere(filters: {
  search?: string;
  statusIds?: number[];
  deliveryMethods?: OrderDeliveryMethod[];
  paymentMethods?: OrderPaymentMethod[];
  createdFrom?: string;
  createdTo?: string;
  flaggedOnly?: boolean;
  finaFailedOnly?: boolean;
  awaitingVerificationOnly?: boolean;
  userId?: number;
}): Prisma.OrderWhereInput | undefined {
  const and: Prisma.OrderWhereInput[] = [];

  if (filters.userId != null) {
    and.push({ userId: filters.userId });
  }

  if (filters.flaggedOnly) {
    and.push({ riskFlags: { some: {} } });
  }

  if (filters.finaFailedOnly) {
    and.push({ finaSyncStatus: "FAILED" });
  }

  if (filters.awaitingVerificationOnly) {
    and.push({ needsStockVerification: true, stockVerifiedAt: null, cancelledAt: null });
  }

  if (filters.search) {
    and.push({
      OR: [
        { orderCode: { contains: filters.search, mode: "insensitive" } },
        { user: { firstName: { contains: filters.search, mode: "insensitive" } } },
        { user: { lastName: { contains: filters.search, mode: "insensitive" } } },
        { user: { email: { contains: filters.search, mode: "insensitive" } } },
      ],
    });
  }

  if (filters.statusIds && filters.statusIds.length > 0) {
    and.push({ statusId: { in: filters.statusIds } });
  }

  if (filters.deliveryMethods && filters.deliveryMethods.length > 0) {
    and.push({ deliveryMethod: { in: filters.deliveryMethods } });
  }

  if (filters.paymentMethods && filters.paymentMethods.length > 0) {
    and.push({ paymentMethod: { in: filters.paymentMethods } });
  }

  if (filters.createdFrom || filters.createdTo) {
    and.push({
      createdAt: {
        ...(filters.createdFrom ? { gte: startOfDayTbilisi(filters.createdFrom) } : {}),
        ...(filters.createdTo ? { lte: endOfDayTbilisi(filters.createdTo) } : {}),
      },
    });
  }

  return and.length > 0 ? { AND: and } : undefined;
}

export type PlaceOrderItemInput = {
  itemType: CartItemType;
  productVariantId?: number | null;
  vehicleListingId?: number | null;
  itemNameKa: string;
  itemNameEn: string;
  itemNameRu: string;
  imageUrl?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  // Last-unit check — see OrderItem.lastUnitAtOrder.
  lastUnitAtOrder?: boolean;
};

export type StockAdjustmentItem = {
  productVariantId: number | null;
  vehicleListingId: number | null;
  quantity: number;
  itemNameKa: string;
};

export type PlaceOrderInput = {
  orderCode: string;
  idempotencyKey: string;
  userId: number;
  deliveryMethod: OrderDeliveryMethod;
  paymentMethod: OrderPaymentMethod;
  statusId: number;
  addressId?: number | null;
  shippingSnapshot?: Prisma.InputJsonValue;
  bankId?: number | null;
  promoCodeId?: number | null;
  promoCodeSnapshot?: string | null;
  promoDiscountPercent?: number | null;
  subtotal: number;
  discountTotal: number;
  deliverySpeed?: OrderDeliverySpeed | null;
  deliveryCost: number;
  deliveryTimeSnapshot?: string | null;
  total: number;
  ipAddress?: string | null;
  // Resolved once by orders.service.ts from paymentMethod (see
  // PaymentStatus's own comment in order.prisma) — purely additive labeling
  // until a real gateway integration exists.
  paymentStatus: PaymentStatus;
  // PENDING when the order has anything to push to FINA (outbox — see
  // fina-sync.service.ts's orderNeedsFinaPush).
  finaSyncStatus: FinaOrderSyncStatus;
  // Last-unit check — see Order.needsStockVerification.
  needsStockVerification: boolean;
  items: PlaceOrderItemInput[];
  // Resolved once by orders.service.ts (same "look up the lookup row by
  // its stable key" pattern as statusId/PENDING above) — applied below to
  // whichever variant/listing rows this order's decrements actually drove
  // to zero stock.
  soldStatusId: number;
  // The exact CartItem rows computeCheckoutTotals actually snapshotted into
  // `items` above — see this function's own cartItem.deleteMany for why
  // this must scope the post-order cart-clear instead of clearing every
  // row the user owns.
  cartItemIds: number[];
};

// Stock-touching loops lock ProductVariant rows (each UPDATE takes a row
// lock held until commit) — always in ascending id order, the same order
// fina-sync.repository.ts's applyFinaAvailability locks them in, so two
// transactions touching an overlapping set can never wait on each other in
// a cycle (deadlock). Vehicle-listing lines (no FINA link) keep their place.
function sortByVariantId<T extends { productVariantId?: number | null }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => (a.productVariantId ?? Number.MAX_SAFE_INTEGER) - (b.productVariantId ?? Number.MAX_SAFE_INTEGER),
  );
}

export const ordersRepository = {
  findByUserId(userId: number) {
    return prisma.order.findMany({
      where: { userId },
      include: { items: { select: { quantity: true } }, status: true },
      orderBy: { createdAt: "desc" },
    });
  },

  findById(id: number) {
    return prisma.order.findUnique({ where: { id }, include: orderItemsInclude });
  },

  // Packing-slip-only extras (see invoice.service.ts's
  // generateOrderPackingSlipPdf) — kept out of orderItemsInclude so the
  // regular order responses don't start carrying them.
  findPackingSlipExtras(userId: number, variantIds: number[]) {
    return Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
      prisma.productVariant.findMany({
        where: { id: { in: variantIds } },
        select: { id: true, sku: true, size: { select: { nameKa: true } }, color: { select: { nameKa: true } } },
      }),
    ]);
  },

  // Idempotency-key lookup — see orders.service.ts's placeOrder, which
  // returns this instead of creating a second order on a retried request.
  findByIdempotencyKey(idempotencyKey: string) {
    return prisma.order.findUnique({ where: { idempotencyKey }, include: orderItemsInclude });
  },

  setTrackingNumber(id: number, trackingNumber: string | null) {
    return prisma.order.update({ where: { id }, data: { trackingNumber } });
  },

  // `stockAdjustment` mirrors placeOrder's own decrement logic in reverse,
  // giving stock back when an order newly becomes CANCELLED (see
  // orders.service.ts's updateOrderStatus) — the only stock-adjusting
  // transition, since CANCELLED is terminal (un-cancelling is no longer
  // allowed at all: it used to symmetrically re-decrement stock here, but
  // that path never re-synced the reversal to FINA and could leave an
  // order's FINA record permanently stuck; a customer who wants the same
  // order again places a genuinely new one via reorderOrder instead).
  // Everything runs in one transaction so the status change and the stock
  // move commit or roll back together.
  //
  // `expectedCurrentStatusId` guards against two concurrent calls (double
  // click, two admins) both reading the same pre-transition status and both
  // applying `stockAdjustment` — the status update below is a compare-and-
  // swap on statusId, same technique as the stock updates' `stockQuantity:
  // { gte }` guard. Whichever request loses the race sees `count === 0` and
  // throws, instead of silently double-restoring stock.
  // Last-unit orders nobody confirmed before `cutoff` (oldest first) — see
  // stock-verification.service.ts.
  // Overdue last-unit checks staff haven't been alerted about yet.
  findOverdueStockVerifications(cutoff: Date, limit: number) {
    return prisma.order.findMany({
      where: {
        needsStockVerification: true,
        stockVerifiedAt: null,
        stockVerificationAlertedAt: null,
        cancelledAt: null,
        createdAt: { lt: cutoff },
      },
      select: {
        id: true,
        orderCode: true,
        total: true,
        createdAt: true,
        user: { select: { firstName: true, lastName: true, phone: true } },
        items: { where: { lastUnitAtOrder: true }, select: { itemNameKa: true } },
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  },

  async updateStatus(
    id: number,
    statusId: number,
    cancellation: {
      cancellationReasonId: number | null;
      cancellationNote: string | null;
      trackingNumber?: string;
      // Last-unit check passed (the first staff move forward) — see
      // Order.stockVerifiedAt.
      stockVerifiedAt?: Date;
    },
    stockAdjustment: {
      direction: "RESTORE";
      items: StockAdjustmentItem[];
      soldStatusId: number;
      availableStatusId: number;
      // Queue the FINA return push (outbox) in this same transaction — set
      // when the order was ever FINA-relevant (see updateOrderStatus).
      queueFinaReturn: boolean;
      // Lines staff couldn't find on the shelf — flagged missingAtVerification
      // (they're already left out of `items`, so their stock stays down).
      missingOrderItemIds?: number[];
      // Those lines' variants: FINA-linked ones get finaHeldQuantity raised,
      // so the next FINA sync (which still counts the unit) can't put it
      // back on the site — see fina-sync.repository.ts.
      heldItems?: { productVariantId: number; quantity: number }[];
    } | undefined,
    expectedCurrentStatusId: number,
    // Staff member making the change (null — automatic, e.g. the FINA
    // re-check confirming a PENDING order).
    changedByUserId: number | null,
  ) {
    await prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: { id, statusId: expectedCurrentStatusId },
        // cancelledAt is set exactly once, atomically, here — the presence
        // of stockAdjustment is exactly "this call is cancelling the order"
        // (see orders.service.ts's updateOrderStatus). Deliberately NOT
        // updatedAt: that field gets bumped by any later order.update
        // (e.g. fina-sync.repository.ts's setOrderFinaSyncStatus on a
        // manual retry, days after the actual cancellation), which used to
        // silently corrupt analytics.repository.ts's cancellation-date
        // filtering.
        data: {
          statusId,
          ...cancellation,
          ...(stockAdjustment ? { cancelledAt: new Date() } : {}),
          ...(stockAdjustment?.queueFinaReturn
            ? { finaSyncStatus: "PENDING" as const, finaPushAttempts: 0 }
            : {}),
        },
      });
      if (result.count === 0) {
        throw new ApiError(
          409,
          "შეკვეთის სტატუსი უკვე შეიცვალა სხვა მოქმედებით — გვერდი განაახლეთ და სცადეთ თავიდან",
        );
      }

      await tx.orderStatusHistory.create({ data: { orderId: id, statusId, changedByUserId } });

      if (!stockAdjustment) return;

      // Cancelling answers any open customer request on the order — a cancel
      // request, or a return request handled by cancelling the delivered
      // order (stock back + FINA return).
      await tx.orderRequest.updateMany({
        where: { orderId: id, status: "OPEN" },
        data: { status: "RESOLVED", resolvedAt: new Date(), resolvedByUserId: changedByUserId },
      });

      if (stockAdjustment.missingOrderItemIds?.length) {
        await tx.orderItem.updateMany({
          where: { orderId: id, id: { in: stockAdjustment.missingOrderItemIds } },
          data: { missingAtVerification: true },
        });
      }

      // Variant rows locked in id order — same order as
      // fina-sync.repository.ts's applyFinaAvailability, so a concurrent
      // FINA stock write and this can't deadlock.
      const restoreAndHold = sortByVariantId([
        ...stockAdjustment.items.map((item) => ({ ...item, hold: false })),
        ...(stockAdjustment.heldItems ?? []).map((item) => ({ ...item, vehicleListingId: null, hold: true })),
      ]);
      for (const item of restoreAndHold) {
        if (item.hold && item.productVariantId != null) {
          await tx.productVariant.updateMany({
            where: { id: item.productVariantId, finaId: { not: null } },
            data: { finaHeldQuantity: { increment: item.quantity } },
          });
        } else if (item.productVariantId != null) {
          await tx.productVariant.update({
            where: { id: item.productVariantId },
            data: { stockQuantity: { increment: item.quantity } },
          });
          // Only undoes the specific SOLD auto-flip placeOrder made — never
          // overwrites a status an admin set independently (e.g. RESERVED).
          await tx.productVariant.updateMany({
            where: {
              id: item.productVariantId,
              statusId: stockAdjustment.soldStatusId,
              stockQuantity: { gt: 0 },
            },
            data: { statusId: stockAdjustment.availableStatusId },
          });
        } else if (item.vehicleListingId != null) {
          await tx.vehicleListing.update({
            where: { id: item.vehicleListingId },
            data: { stockQuantity: { increment: item.quantity } },
          });
          await tx.vehicleListing.updateMany({
            where: {
              id: item.vehicleListingId,
              statusId: stockAdjustment.soldStatusId,
              stockQuantity: { gt: 0 },
            },
            data: { statusId: stockAdjustment.availableStatusId },
          });
        }
      }
    });

    return prisma.order.findUniqueOrThrow({ where: { id }, include: orderItemsInclude });
  },

  // Admin-only: every user's orders, not scoped to a single owner. Real
  // server-side pagination (skip/take), same pattern as
  // error-logs.repository.ts's list() — the order table has no natural cap
  // the way most other admin list endpoints' data does, so it can grow far
  // larger than those (which still fetch everything and paginate
  // client-side via usePagination on the frontend).
  findManyAdmin(
    filters: {
      search?: string;
      statusIds?: number[];
      deliveryMethods?: OrderDeliveryMethod[];
      paymentMethods?: OrderPaymentMethod[];
      createdFrom?: string;
      createdTo?: string;
      flaggedOnly?: boolean;
    },
    skip: number,
    take: number,
  ) {
    return prisma.order.findMany({
      where: buildAdminWhere(filters),
      include: {
        items: { select: { quantity: true } },
        status: true,
        user: { select: buyerSelect },
        _count: { select: { riskFlags: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  },

  // Sibling to findManyAdmin above — reuses the same buildAdminWhere so the
  // two never drift on what counts as "matching the current filters".
  count(filters: {
    search?: string;
    statusIds?: number[];
    deliveryMethods?: OrderDeliveryMethod[];
    paymentMethods?: OrderPaymentMethod[];
    createdFrom?: string;
    createdTo?: string;
    flaggedOnly?: boolean;
  }) {
    return prisma.order.count({ where: buildAdminWhere(filters) });
  },

  // Atomically re-checks + decrements stock for every line, creates the
  // Order + OrderItem rows, and empties the buyer's cart — all inside one
  // transaction, so a stock shortfall on any single line rolls the whole
  // checkout back instead of leaving a partially-decremented cart. No
  // reservation/lock system exists anywhere in this codebase (see
  // cart.service.ts's own soft stock checks); this conditional
  // updateMany-then-check-count is the same atomicity guarantee without
  // needing one. Whichever rows this decrement actually drives to zero (or
  // below, in the unlikely case two decrements race past the gte check on
  // different lines of the same order) get flipped to the SOLD status —
  // a second conditional updateMany, scoped by the post-decrement value, so
  // no extra read-back of the row is needed.
  async placeOrder(input: PlaceOrderInput) {
    return prisma.$transaction(async (tx) => {
      // Re-checks the promo code's usage-limit/per-user-reuse rules against
      // the DB's current state, inside this same transaction — the
      // resolvePromoCodeForItems check the caller already did (see
      // orders.service.ts's computeCheckoutTotals) ran well before this
      // transaction even opened, so on its own it's a classic TOCTOU race:
      // two concurrent checkouts near a promo's usage cap could both pass
      // that earlier check and both redeem it. A blocking advisory lock,
      // scoped to this one promo code, forces a second concurrent checkout
      // using the same code to wait for the first to commit (or roll back)
      // before it re-counts — so the recount below always sees the other
      // transaction's result, not a stale pre-commit snapshot.
      if (input.promoCodeId != null) {
        // $executeRaw, not $queryRaw — pg_advisory_xact_lock (the blocking
        // variant, unlike fina-sync.service.ts's pg_try_advisory_xact_lock)
        // returns void, which the query engine can't deserialize as a
        // result column; $executeRaw doesn't attempt to.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PROMO_CODE_LOCK_NAMESPACE}, ${input.promoCodeId})`;

        const promo = await tx.promoCode.findUnique({
          where: { id: input.promoCodeId },
          select: { usageLimit: true, isActive: true, startDate: true, endDate: true },
        });
        if (!promo) {
          throw new ApiError(400, "პრომო კოდი ვეღარ მოიძებნა");
        }
        // Deactivated by an admin, or expired, between the checkout preview
        // and this commit — re-checked here under the same lock as the
        // usage limits below.
        const now = new Date();
        if (!promo.isActive || promo.startDate > now || promo.endDate < now) {
          throw new ApiError(400, "პრომო კოდი აღარ მოქმედებს — წაშალეთ და სცადეთ თავიდან", "PROMO_CODE_EXPIRED");
        }

        // Excludes CANCELLED orders — same reasoning as promo-codes.repository.ts's
        // countUsage/hasUserUsed, which this re-check must stay consistent with.
        const alreadyUsedByUser = await tx.order.count({
          where: {
            promoCodeId: input.promoCodeId,
            userId: input.userId,
            status: { key: { not: "CANCELLED" } },
          },
        });
        if (alreadyUsedByUser > 0) {
          throw new ApiError(400, "თქვენ უკვე გამოიყენეთ ეს პრომო კოდი");
        }

        if (promo.usageLimit != null) {
          const usageCount = await tx.order.count({
            where: { promoCodeId: input.promoCodeId, status: { key: { not: "CANCELLED" } } },
          });
          if (usageCount >= promo.usageLimit) {
            throw new ApiError(400, "პრომო კოდის გამოყენების ლიმიტი ამოწურულია");
          }
        }
      }

      // Id order for the row locks — see sortByVariantId.
      for (const item of sortByVariantId(input.items)) {
        if (item.productVariantId != null) {
          // isActive: true guards against a variant deactivated in the
          // narrow race window between computeCheckoutTotals's read and
          // this transaction — same TOCTOU reasoning as the stockQuantity
          // condition it's alongside.
          const result = await tx.productVariant.updateMany({
            where: { id: item.productVariantId, isActive: true, stockQuantity: { gte: item.quantity } },
            data: { stockQuantity: { decrement: item.quantity } },
          });
          if (result.count === 0) {
            throw new ApiError(409, `"${item.itemNameKa}" — მარაგში საკმარისი რაოდენობა აღარ არის`);
          }
          await tx.productVariant.updateMany({
            where: { id: item.productVariantId, stockQuantity: { lte: 0 } },
            data: { statusId: input.soldStatusId },
          });
        } else if (item.vehicleListingId != null) {
          // Same isActive guard as the productVariant branch above, plus
          // the listing must still be AVAILABLE — staff marking it
          // RESERVED/SOLD between the checkout read and this write must
          // win (vehicle-listing-availability.ts).
          const result = await tx.vehicleListing.updateMany({
            where: {
              id: item.vehicleListingId,
              isActive: true,
              stockQuantity: { gte: item.quantity },
              status: { key: LISTING_AVAILABLE_STATUS_KEY },
            },
            data: { stockQuantity: { decrement: item.quantity } },
          });
          if (result.count === 0) {
            throw new ApiError(409, `"${item.itemNameKa}" — აღარ არის ხელმისაწვდომი`);
          }
          await tx.vehicleListing.updateMany({
            where: { id: item.vehicleListingId, stockQuantity: { lte: 0 } },
            data: { statusId: input.soldStatusId },
          });
        }
      }

      const { items, soldStatusId: _soldStatusId, cartItemIds, ...orderData } = input;
      const order = await tx.order.create({ data: orderData });
      await tx.orderStatusHistory.create({ data: { orderId: order.id, statusId: orderData.statusId } });
      await tx.orderItem.createMany({
        data: items.map((item) => ({ ...item, orderId: order.id })),
      });
      // Scoped to exactly the cart rows this order's `items` were snapshotted
      // from (see computeCheckoutTotals in orders.service.ts) — was
      // `{ where: { userId: input.userId } }`, clearing the customer's
      // *entire* cart regardless of what actually got ordered. Between that
      // snapshot and this transaction committing there's a real window
      // (resolveDelivery, resolveBank, two lookup queries, and — for a
      // promo-code order — a *blocking* advisory-lock wait a few lines
      // above), during which the customer could add something new in
      // another tab; the old unscoped delete silently discarded it. The
      // userId condition stays as defense-in-depth (these ids are already
      // this user's own, from their own cart read) rather than the only
      // guard.
      await tx.cartItem.deleteMany({ where: { id: { in: cartItemIds }, userId: input.userId } });

      return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderItemsInclude });
    });
  },
};
