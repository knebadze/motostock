import { z } from "zod";
import { queryBoolean } from "../../lib/query-boolean.js";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";
import { cartItemTypeSchema } from "../cart/cart.schema.js";
import { lookupItemResponseSchema } from "../lookups/lookups.schema.js";

// How the order is delivered vs how it's paid — chosen separately at
// checkout (see orders.service.ts's assertCheckoutMethods for which
// combinations are valid and which ones the admin switched off).
export const orderDeliveryMethodSchema = z.enum(["COURIER", "PICKUP"]);
export const orderPaymentMethodSchema = z.enum(["CARD", "ON_DELIVERY", "IN_STORE"]);
export const orderDeliverySpeedSchema = z.enum(["STANDARD", "EXPRESS"]);

export const checkoutInputSchema = registry.register(
  "CheckoutInput",
  z
    .object({
      deliveryMethod: orderDeliveryMethodSchema,
      paymentMethod: orderPaymentMethodSchema,
      addressId: z.int().positive().optional(),
      deliverySpeed: orderDeliverySpeedSchema.optional(),
      promoCode: z.string().trim().min(1).max(30).optional(),
      bankId: z.int().positive().optional(),
      // Client-generated once per checkout session (see orders.service.ts's
      // placeOrder) and resent unchanged on every retry — required on both
      // this and the preview route since they share one schema, but only
      // placeOrder actually reads it.
      idempotencyKey: z.string().trim().min(1).max(100),
    })
    .superRefine((data, ctx) => {
      if (data.deliveryMethod === "COURIER" && data.addressId == null) {
        ctx.addIssue({
          code: "custom",
          message: "კურიერით მიწოდებისას მისამართის მითითება საჭიროა",
          path: ["addressId"],
        });
      }
      if (data.paymentMethod === "CARD" && data.bankId == null) {
        ctx.addIssue({
          code: "custom",
          message: "ბარათით გადახდისას ბანკის მითითება საჭიროა",
          path: ["bankId"],
        });
      }
    }),
);
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

export const orderIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

// The admin's answer for a FINA push whose outcome is unknown — see
// fina-sync.service.ts's resolveOrderFinaPush.
export const resolveFinaPushSchema = registry.register(
  "ResolveFinaPushInput",
  z.discriminatedUnion("outcome", [
    z.object({
      outcome: z.literal("RECORDED"),
      // Required when the outstanding document is the sale.
      finaOperationId: z.int().positive().optional().openapi({ example: 12345 }),
    }),
    z.object({ outcome: z.literal("NOT_RECORDED") }),
  ]),
);
export type ResolveFinaPushInput = z.infer<typeof resolveFinaPushSchema>;

// Cross-field rule ("reason required when the target status is CANCELLED")
// isn't checked here — this schema only sees statusId, not the status's
// key, and the mapping is a DB row (OrderStatus is admin-editable, not a
// fixed enum). That check happens in orders.service.ts's updateOrderStatus.
export const updateOrderStatusSchema = registry.register(
  "UpdateOrderStatusInput",
  z.object({
    statusId: z.int().positive(),
    cancellationReasonId: z.int().positive().optional(),
    cancellationNote: z.string().trim().min(1).optional(),
    // Only used when moving a COURIER order to SHIPPED.
    trackingNumber: z.string().trim().min(1).max(100).optional(),
    // Cancelling with reason OUT_OF_STOCK after the shelf check: the order
    // lines that weren't there (their stock isn't restored).
    missingOrderItemIds: z.array(z.int().positive()).max(100).optional(),
  }),
);
export const updateOrderTrackingSchema = registry.register(
  "UpdateOrderTrackingInput",
  z.object({
    // Empty / null clears it.
    trackingNumber: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .transform((value) => (value ? value : null)),
  }),
);
export type UpdateOrderTrackingInput = z.infer<typeof updateOrderTrackingSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

const shippingSnapshotSchema = z.object({
  phone: z.string(),
  city: z.object({
    id: z.int(),
    key: z.string(),
    nameKa: z.string(),
    nameEn: z.string(),
    nameRu: z.string(),
    isTbilisi: z.boolean(),
  }),
  street: z.string(),
  building: z.string().nullable(),
  apartment: z.string().nullable(),
  postalCode: z.string().nullable(),
});

const promoCodeSummarySchema = z.object({
  code: z.string(),
  discountPercent: z.number(),
});

// id is null in a checkout preview (nothing persisted yet) and set once the
// order is actually placed — same shape reused for both so the frontend
// doesn't need two near-identical item types.
export const orderItemResponseSchema = registry.register(
  "OrderItem",
  z.object({
    id: z.int().nullable(),
    itemType: cartItemTypeSchema,
    // Only set for product items (null for vehicle listings) — lets the
    // admin order-detail view correlate a FINA stock-sync result (see
    // fina-sync module's syncOrderStock) back to the matching line item.
    productVariantId: z.int().nullable(),
    itemName: localizedStringSchema,
    imageUrl: z.string().nullable(),
    quantity: z.int(),
    unitPrice: z.number().openapi({ example: 89.99 }),
    lineTotal: z.number().openapi({ example: 179.98 }),
    // Placed orders only (not the checkout preview) — last-unit check, see
    // OrderItem.lastUnitAtOrder / missingAtVerification.
    lastUnitAtOrder: z.boolean().optional(),
    missingAtVerification: z.boolean().optional(),
  }),
);

// Extends the shared item shape with a live stock status — only meaningful
// in a preview (freshly FINA-synced, see orders.service.ts's
// computeCheckoutTotals), not on a placed order's persisted items.
const checkoutPreviewItemResponseSchema = orderItemResponseSchema.extend({
  inStock: z.boolean(),
  availableQuantity: z.int(),
});

export const checkoutPreviewResponseSchema = registry.register(
  "CheckoutPreview",
  z.object({
    items: z.array(checkoutPreviewItemResponseSchema),
    subtotal: z.number(),
    discountTotal: z.number(),
    deliverySpeed: orderDeliverySpeedSchema.nullable(),
    deliveryCost: z.number(),
    deliveryTimeSnapshot: z.string().nullable(),
    total: z.number(),
    promoCode: promoCodeSummarySchema.nullable(),
    // True when every cart item already has an active discount and
    // promo-stacking is off — no promo code could change any item's price
    // in this state, so the checkout UI disables the promo input instead of
    // letting the customer spend a one-time code for zero benefit.
    promoCodeBlocked: z.boolean(),
    // True if any item's requested quantity exceeds live stock — the
    // frontend should block order placement while this is true.
    hasStockIssues: z.boolean(),
  }),
);

const orderBankSchema = z.object({
  id: z.int(),
  key: z.string(),
  name: localizedStringSchema,
  logoUrl: z.string().nullable(),
});

// See order.prisma's PaymentStatus — whether a real bank gateway has
// actually confirmed payment for this order, entirely independent of
// delivery/payment method/status. NOT_APPLICABLE covers both non-CARD orders and
// CARD orders placed before any gateway integration exists; nothing in the
// checkout/status flow reads or enforces this yet (see orders.service.ts).
export const orderRequestTypeSchema = z.enum(["CANCEL", "RETURN"]);
export const orderRequestStatusSchema = z.enum(["OPEN", "RESOLVED"]);

const orderStatusHistoryEntrySchema = z.object({
  status: lookupItemResponseSchema,
  createdAt: z.iso.datetime(),
});

export const orderRequestResponseSchema = registry.register(
  "OrderRequest",
  z.object({
    id: z.int(),
    type: orderRequestTypeSchema,
    status: orderRequestStatusSchema,
    reason: z.string().nullable(),
    createdAt: z.iso.datetime(),
    resolvedAt: z.iso.datetime().nullable(),
  }),
);

// Customer's cancel/return request — a message to the shop, not an action.
export const createOrderRequestSchema = registry.register(
  "CreateOrderRequestInput",
  z.object({
    type: orderRequestTypeSchema,
    reason: z.string().trim().max(1000).optional(),
  }),
);
export type CreateOrderRequestInput = z.infer<typeof createOrderRequestSchema>;

export const orderRequestIdParamSchema = z.object({
  requestId: z.coerce.number().int().positive(),
});

export const resolveOrderRequestSchema = registry.register(
  "ResolveOrderRequestInput",
  z.object({
    adminNote: z.string().trim().max(1000).optional(),
  }),
);
export type ResolveOrderRequestInput = z.infer<typeof resolveOrderRequestSchema>;

export const listOrderRequestsQuerySchema = z.object({
  status: orderRequestStatusSchema.optional(),
  // Resolved history only (open requests always come back in full).
  page: z.coerce.number().int().positive().max(100000).optional(),
});
export type ListOrderRequestsQuery = z.infer<typeof listOrderRequestsQuerySchema>;

export const paymentStatusSchema = z.enum([
  "NOT_APPLICABLE",
  "AWAITING_PAYMENT",
  "PAID",
  "FAILED",
  "REFUNDED",
]);

export const orderResponseSchema = registry.register(
  "Order",
  z.object({
    id: z.int().openapi({ example: 1 }),
    orderCode: z.string().openapi({ example: "4K7QRX9P" }),
    status: lookupItemResponseSchema,
    deliveryMethod: orderDeliveryMethodSchema,
    paymentMethod: orderPaymentMethodSchema,
    shippingSnapshot: shippingSnapshotSchema.nullable(),
    promoCode: promoCodeSummarySchema.nullable(),
    bank: orderBankSchema.nullable(),
    paymentStatus: paymentStatusSchema,
    paymentTransactionId: z.string().nullable(),
    paidAt: z.iso.datetime().nullable(),
    paymentPlanLabel: z.string().nullable(),
    items: z.array(orderItemResponseSchema),
    subtotal: z.number(),
    discountTotal: z.number(),
    deliverySpeed: orderDeliverySpeedSchema.nullable(),
    deliveryCost: z.number(),
    deliveryTimeSnapshot: z.string().nullable(),
    // Courier tracking number (COURIER orders, entered by staff).
    trackingNumber: z.string().nullable(),
    // Last-unit check: waits for staff to find the item on the shelf
    // (stockVerifiedAt null = not checked yet).
    needsStockVerification: z.boolean(),
    stockVerifiedAt: z.iso.datetime().nullable(),
    total: z.number(),
    createdAt: z.iso.datetime(),
    // Oldest first.
    statusHistory: z.array(orderStatusHistoryEntrySchema),
    // Newest first.
    requests: z.array(orderRequestResponseSchema),
  }),
);

export const orderSummaryResponseSchema = registry.register(
  "OrderSummary",
  z.object({
    id: z.int(),
    orderCode: z.string(),
    status: lookupItemResponseSchema,
    total: z.number(),
    itemCount: z.int(),
    createdAt: z.iso.datetime(),
    // Estimated, not a hard commitment — parsed from deliveryTimeSnapshot's
    // free text (see orders.service.ts's computeEstimatedDeliveryDate). Null
    // for PICKUP orders (no delivery time snapshot exists) or if the text
    // didn't contain a parseable number.
    estimatedDeliveryDate: z.iso.datetime().nullable(),
  }),
);

// "Buy again" result — one entry per line item on the source order, not per
// cart row, so the frontend can show exactly why each original item did or
// didn't make it back into the cart (see orders.service.ts's reorderOrder).
export const reorderItemStatusSchema = z.enum(["ADDED", "PARTIAL", "UNAVAILABLE"]);

export const reorderItemResultSchema = registry.register(
  "ReorderItemResult",
  z.object({
    itemName: localizedStringSchema,
    requestedQuantity: z.int(),
    addedQuantity: z.int(),
    status: reorderItemStatusSchema,
  }),
);

export const reorderResultResponseSchema = registry.register(
  "ReorderResult",
  z.object({ items: z.array(reorderItemResultSchema) }),
);

// Admin-only surface below — every route using these is gated by
// requireRole(ROLES.ADMIN) in orders.routes.ts, not just requireAuth.

const buyerSummarySchema = z.object({
  id: z.int(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.email(),
});

// ?statusIds=1&statusIds=2 parses to a string[] via qs, but a single
// ?statusIds=1 parses to a bare string — normalize both into an array
// before coercing, same pattern as wishlist.schema.ts's idListQuerySchema.
const idListQuerySchema = z
  .preprocess(
    (value) => (value == null ? undefined : Array.isArray(value) ? value : [value]),
    z.array(z.coerce.number().int().positive()),
  )
  .optional();

const deliveryMethodListQuerySchema = z
  .preprocess(
    (value) => (value == null ? undefined : Array.isArray(value) ? value : [value]),
    z.array(orderDeliveryMethodSchema),
  )
  .optional();

const paymentMethodListQuerySchema = z
  .preprocess(
    (value) => (value == null ? undefined : Array.isArray(value) ? value : [value]),
    z.array(orderPaymentMethodSchema),
  )
  .optional();

export const listOrdersQuerySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  statusIds: idListQuerySchema,
  deliveryMethods: deliveryMethodListQuerySchema,
  paymentMethods: paymentMethodListQuerySchema,
  createdFrom: z.iso.date().optional(),
  createdTo: z.iso.date().optional(),
  // Narrows to orders with at least one OrderRiskFlag row — see
  // fraud.service.ts's evaluateOrderRisk (admin-only, flag-for-review, never
  // an automatic block).
  flaggedOnly: queryBoolean.optional(),
  // Narrows to orders whose FINA push failed — the dashboard's "needs
  // action" tile links here (see dashboard.service.ts).
  finaFailedOnly: queryBoolean.optional(),
  // Last-unit orders still waiting for the shelf check — the cashier's
  // to-do list (see Order.needsStockVerification).
  awaitingVerificationOnly: queryBoolean.optional(),
  // One customer's orders — the admin user-detail modal's "all orders" link.
  userId: z.coerce.number().int().positive().optional(),
  // Real server-side pagination (skip/take), same pattern as
  // error-logs.schema.ts — both optional, no `.default()` (defaults are
  // applied in the controller instead, see that file's comment for why: an
  // output key zod infers as required-but-defaulted breaks Express's route
  // handler overload resolution against the default ParsedQs query type).
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const orderRiskFlagTypeSchema = z.enum([
  "NEW_ACCOUNT_HIGH_VALUE",
  "ORDER_VELOCITY",
  "PROMO_CODE_MULTI_ACCOUNT",
  "SHARED_IP_MULTIPLE_ACCOUNTS",
]);

export const orderRiskFlagResponseSchema = registry.register(
  "OrderRiskFlag",
  z.object({
    type: orderRiskFlagTypeSchema,
    detail: z.string().nullable(),
    createdAt: z.iso.datetime(),
  }),
);

// See order.prisma's FinaOrderSyncStatus — whether this order's current
// state (a placed sale, or its return once cancelled) is actually reflected
// in FINA. NOT_APPLICABLE means nothing to retry (no FINA-linked items, or
// FINA/its Settings aren't configured); FAILED is what the admin order list
// flags with the manual retry button. PENDING is queued/being retried
// automatically (outbox — see fina-sync.service.ts's runOrderPush).
export const finaOrderSyncStatusSchema = z.enum(["NOT_APPLICABLE", "PENDING", "SYNCED", "FAILED"]);

export const adminOrderSummaryResponseSchema = registry.register(
  "AdminOrderSummary",
  orderSummaryResponseSchema.extend({
    deliveryMethod: orderDeliveryMethodSchema,
    paymentMethod: orderPaymentMethodSchema,
    buyer: buyerSummarySchema,
    hasRiskFlags: z.boolean(),
    // Last-unit order not checked on the shelf yet.
    awaitingStockVerification: z.boolean(),
    // ...and already past its deadline (staff were alerted).
    stockVerificationOverdue: z.boolean(),
    finaSyncStatus: finaOrderSyncStatusSchema,
  }),
);

export const adminOrderResponseSchema = registry.register(
  "AdminOrder",
  orderResponseSchema.extend({
    buyer: buyerSummarySchema,
    riskFlags: z.array(orderRiskFlagResponseSchema),
    cancellationReason: lookupItemResponseSchema.nullable(),
    cancellationNote: z.string().nullable(),
    finaSyncStatus: finaOrderSyncStatusSchema,
    finaOutOperationId: z.int().nullable(),
    // Why the last FINA push failed (or is waiting) — see order.prisma.
    finaLastError: z.string().nullable(),
    // FINA may or may not have the last document — the admin must check
    // FINA and resolve (POST /orders/{id}/fina-resolve) instead of retrying.
    finaPushUncertain: z.boolean(),
    // Last-unit check still open: when staff get alerted (createdAt +
    // Settings orderStockVerificationHours). null — nothing to check.
    stockVerificationDeadline: z.iso.datetime().nullable(),
    statusHistory: z.array(
      orderStatusHistoryEntrySchema.extend({
        // null — automatic (checkout, FINA re-check) or a backfilled entry.
        changedBy: z.object({ firstName: z.string(), lastName: z.string() }).nullable(),
      }),
    ),
    requests: z.array(orderRequestResponseSchema.extend({ adminNote: z.string().nullable() })),
  }),
);

// Admin "requests" inbox row.
export const adminOrderRequestResponseSchema = registry.register(
  "AdminOrderRequest",
  orderRequestResponseSchema.extend({
    adminNote: z.string().nullable(),
    order: z.object({
      id: z.int(),
      orderCode: z.string(),
      total: z.number(),
      status: lookupItemResponseSchema,
    }),
    buyer: z.object({
      id: z.int(),
      firstName: z.string(),
      lastName: z.string(),
      email: z.email(),
      phone: z.string().nullable(),
    }),
    resolvedBy: z.object({ firstName: z.string(), lastName: z.string() }).nullable(),
  }),
);

// Defaults to "ka" in the controller (not `.default()` here) — same reason
// as listOrdersQuerySchema's page/pageSize above.
export const downloadInvoiceQuerySchema = z.object({
  locale: z.enum(["ka", "en", "ru"]).optional(),
});
export type DownloadInvoiceQuery = z.infer<typeof downloadInvoiceQuerySchema>;
