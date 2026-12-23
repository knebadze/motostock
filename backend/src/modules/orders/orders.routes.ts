import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { checkoutRateLimit } from "../../middleware/rateLimit.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ROLES } from "../../lib/roles.js";
import * as ordersController from "./orders.controller.js";
import {
  adminOrderResponseSchema,
  adminOrderSummaryResponseSchema,
  checkoutInputSchema,
  checkoutPreviewResponseSchema,
  downloadInvoiceQuerySchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  resolveFinaPushSchema,
  orderResponseSchema,
  orderSummaryResponseSchema,
  reorderResultResponseSchema,
  updateOrderStatusSchema,
  updateOrderTrackingSchema,
  createOrderRequestSchema,
  orderRequestIdParamSchema,
  resolveOrderRequestSchema,
  listOrderRequestsQuerySchema,
  adminOrderRequestResponseSchema,
} from "./orders.schema.js";

export const ordersRouter = Router();

// Mounted on its own /api/orders prefix (not shared with /api/users like
// addresses/garage/wishlist/cart) — every route here always requires a
// logged-in user (checkout has no guest mode, unlike cart/wishlist), so a
// blanket router-level requireAuth is safe: the router-mount-order 401 bug
// that hit garage/addresses only bites when routers sharing a prefix have
// different auth requirements, which doesn't apply here.
ordersRouter.use(requireAuth);

ordersRouter.post(
  "/checkout/preview",
  checkoutRateLimit,
  validate(checkoutInputSchema),
  ordersController.preview,
);
ordersRouter.post(
  "/checkout",
  checkoutRateLimit,
  validate(checkoutInputSchema),
  ordersController.checkout,
);
ordersRouter.get("/me", ordersController.list);
ordersRouter.get("/me/:id", validate(orderIdParamSchema, "params"), ordersController.getOne);
ordersRouter.get(
  "/me/:id/invoice",
  validate(orderIdParamSchema, "params"),
  validate(downloadInvoiceQuerySchema, "query"),
  ordersController.downloadInvoice,
);
ordersRouter.post(
  "/me/:id/reorder",
  validate(orderIdParamSchema, "params"),
  ordersController.reorder,
);
// Customer cancel/return request — a message to the shop (see
// order-requests.service.ts). Same rate limit as checkout: it emails staff.
ordersRouter.post(
  "/me/:id/requests",
  checkoutRateLimit,
  validate(orderIdParamSchema, "params"),
  validate(createOrderRequestSchema),
  ordersController.createRequest,
);

// Admin-only, declared after /checkout*, /me, /me/:id above — "/me" is a
// literal path matched before Express ever tries "/:id" against it, so
// these can't swallow the customer routes regardless of declaration order,
// but keeping admin routes last mirrors the public-then-admin convention
// used elsewhere (e.g. vehicle-listing.routes.ts).
ordersRouter.get(
  "/",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(listOrdersQuerySchema, "query"),
  ordersController.listAll,
);
// Requests inbox — literal paths, declared before "/:id".
ordersRouter.get(
  "/requests",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(listOrderRequestsQuerySchema, "query"),
  ordersController.listRequests,
);
ordersRouter.get(
  "/requests/open-count",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  ordersController.countOpenRequests,
);
ordersRouter.patch(
  "/requests/:requestId/resolve",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderRequestIdParamSchema, "params"),
  validate(resolveOrderRequestSchema),
  ordersController.resolveRequest,
);
ordersRouter.get(
  "/:id",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  ordersController.getAny,
);
ordersRouter.get(
  "/:id/invoice",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  validate(downloadInvoiceQuerySchema, "query"),
  ordersController.downloadAnyInvoice,
);
ordersRouter.get(
  "/:id/packing-slip",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  ordersController.downloadAnyPackingSlip,
);
ordersRouter.patch(
  "/:id/status",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  validate(updateOrderStatusSchema),
  ordersController.updateStatus,
);
ordersRouter.patch(
  "/:id/tracking",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  validate(updateOrderTrackingSchema),
  ordersController.updateTracking,
);
ordersRouter.post(
  "/:id/fina-sync",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  ordersController.retryFinaSync,
);
ordersRouter.post(
  "/:id/fina-resolve",
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(orderIdParamSchema, "params"),
  validate(resolveFinaPushSchema),
  ordersController.resolveFinaSync,
);

const security = [{ cookieAuth: [] }];
const listResponse = z.object({ orders: z.array(orderSummaryResponseSchema) });
const orderResponse = z.object({ order: orderResponseSchema });
const adminListResponse = z.object({
  orders: z.array(adminOrderSummaryResponseSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
const adminOrderResponse = z.object({ order: adminOrderResponseSchema });

registry.registerPath({
  method: "post",
  path: "/orders/checkout/preview",
  tags: ["Orders"],
  summary: "Compute checkout totals (items, discounts, promo code) for the caller's current cart without placing an order",
  security,
  request: { body: { content: { "application/json": { schema: checkoutInputSchema } } } },
  responses: {
    200: { description: "Checkout preview", content: { "application/json": { schema: checkoutPreviewResponseSchema } } },
    400: { description: "Empty cart or invalid promo code", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Email not verified", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/orders/checkout",
  tags: ["Orders"],
  summary: "Place an order from the caller's current cart (snapshots prices/address/promo code, decrements stock, clears the cart)",
  security,
  request: { body: { content: { "application/json": { schema: checkoutInputSchema } } } },
  responses: {
    201: { description: "Order placed", content: { "application/json": { schema: orderResponse } } },
    400: { description: "Empty cart or invalid promo code", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Email not verified", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Address not found", content: { "application/json": { schema: errorResponseSchema } } },
    409: { description: "Out of stock", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/me",
  tags: ["Orders"],
  summary: "List the caller's placed orders",
  security,
  responses: {
    200: { description: "Orders", content: { "application/json": { schema: listResponse } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/me/{id}",
  tags: ["Orders"],
  summary: "Get one of the caller's placed orders in full detail",
  security,
  request: { params: orderIdParamSchema },
  responses: {
    200: { description: "Order", content: { "application/json": { schema: orderResponse } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/me/{id}/invoice",
  tags: ["Orders"],
  summary: "Download one of the caller's placed orders as a PDF invoice",
  security,
  request: { params: orderIdParamSchema, query: downloadInvoiceQuerySchema },
  responses: {
    200: { description: "PDF invoice", content: { "application/pdf": { schema: { type: "string", format: "binary" } } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/orders/me/{id}/reorder",
  tags: ["Orders"],
  summary: "Re-add a past order's items to the caller's cart, per-item best-effort (skips/partially-adds items no longer purchasable)",
  security,
  request: { params: orderIdParamSchema },
  responses: {
    200: { description: "Reorder result", content: { "application/json": { schema: reorderResultResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders",
  tags: ["Orders"],
  summary: "List every order across every buyer, with search/status/delivery/payment/date filters (admin only)",
  security,
  request: { query: listOrdersQuerySchema },
  responses: {
    200: { description: "Orders", content: { "application/json": { schema: adminListResponse } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/{id}",
  tags: ["Orders"],
  summary: "Get any order in full detail, including the buyer (admin only)",
  security,
  request: { params: orderIdParamSchema },
  responses: {
    200: { description: "Order", content: { "application/json": { schema: adminOrderResponse } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/orders/{id}/status",
  tags: ["Orders"],
  summary: "Change an order's status, emailing the buyer a status-specific notification when one is configured (admin only)",
  security,
  request: {
    params: orderIdParamSchema,
    body: { content: { "application/json": { schema: updateOrderStatusSchema } } },
  },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: adminOrderResponse } } },
    400: { description: "Invalid status, or the order is already CANCELLED (terminal — status changes are refused; the customer can reorder instead)", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/orders/{id}/tracking",
  tags: ["Orders"],
  summary: "Set or clear a COURIER order's tracking number (admin/operator)",
  security,
  request: {
    params: orderIdParamSchema,
    body: { content: { "application/json": { schema: updateOrderTrackingSchema } } },
  },
  responses: {
    200: { description: "Updated", content: { "application/json": { schema: adminOrderResponse } } },
    400: { description: "Not a COURIER order", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/orders/{id}/fina-resolve",
  tags: ["Orders"],
  summary: "Record the admin's check of FINA for an uncertain push: the document is there (sale: with its operation id) or it isn't (re-queued) — admin/operator",
  security,
  request: {
    params: orderIdParamSchema,
    body: { content: { "application/json": { schema: resolveFinaPushSchema } } },
  },
  responses: {
    200: { description: "Resolved — see the order's finaSyncStatus", content: { "application/json": { schema: adminOrderResponse } } },
    400: { description: "Nothing to resolve, or the sale's operation id is missing", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
    429: { description: "A push is in progress right now", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/orders/{id}/fina-sync",
  tags: ["Orders"],
  summary: "Manually retry pushing this order's sale (or, if cancelled, its return) to FINA after a prior failure (admin only)",
  security,
  request: { params: orderIdParamSchema },
  responses: {
    200: { description: "Retried — see the order's finaSyncStatus for the result", content: { "application/json": { schema: adminOrderResponse } } },
    400: { description: "Nothing to retry (FINA not configured, Settings not filled in, no FINA-linked items, or the order is already SYNCED)", content: { "application/json": { schema: errorResponseSchema } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Insufficient permissions", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
    502: { description: "FINA API call failed", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/{id}/invoice",
  tags: ["Orders"],
  summary: "Any order's PDF invoice, opened inline for printing (admin/operator)",
  security,
  request: { params: orderIdParamSchema, query: downloadInvoiceQuerySchema },
  responses: {
    200: { description: "PDF invoice", content: { "application/pdf": { schema: { type: "string", format: "binary" } } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Not an admin/operator", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Order not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/{id}/packing-slip",
  tags: ["Orders"],
  summary: "Any order's PDF packing slip (items, SKU, size/color, no prices), opened inline for printing (admin/operator)",
  security,
  request: { params: orderIdParamSchema },
  responses: {
    200: { description: "PDF packing slip", content: { "application/pdf": { schema: { type: "string", format: "binary" } } } },
    401: { description: "Not authenticated", content: { "application/json": { schema: errorResponseSchema } } },
    403: { description: "Not an admin/operator", content: { "application/json": { schema: errorResponseSchema } } },
    404: { description: "Order not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/orders/me/{id}/requests",
  tags: ["Orders"],
  summary: "Ask the shop to cancel or take back an order (notifies the admin; changes nothing by itself)",
  security,
  request: {
    params: orderIdParamSchema,
    body: { content: { "application/json": { schema: createOrderRequestSchema } } },
  },
  responses: {
    201: { description: "Request sent — the updated order", content: { "application/json": { schema: orderResponse } } },
    400: {
      description: "Not allowed at this order status / return period over",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    404: { description: "Order not found", content: { "application/json": { schema: errorResponseSchema } } },
    409: {
      description: "An open request of this type already exists",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/requests",
  tags: ["Orders"],
  summary: "Customer cancel/return requests (admin/operator)",
  security,
  request: { query: listOrderRequestsQuerySchema },
  responses: {
    200: {
      description: "Requests, newest first",
      content: {
        "application/json": {
          schema: z.object({
            requests: z.array(adminOrderRequestResponseSchema),
            total: z.int(),
            page: z.int(),
            pageSize: z.int(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/orders/requests/open-count",
  tags: ["Orders"],
  summary: "Number of open customer requests — admin header bell (admin/operator)",
  security,
  responses: {
    200: { description: "Open count", content: { "application/json": { schema: z.object({ count: z.int() }) } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/orders/requests/{requestId}/resolve",
  tags: ["Orders"],
  summary: "Mark a customer request handled (admin/operator)",
  security,
  request: {
    params: orderRequestIdParamSchema,
    body: { content: { "application/json": { schema: resolveOrderRequestSchema } } },
  },
  responses: {
    200: {
      description: "Resolved request",
      content: { "application/json": { schema: z.object({ request: adminOrderRequestResponseSchema }) } },
    },
    404: { description: "Not found", content: { "application/json": { schema: errorResponseSchema } } },
    409: { description: "Already resolved", content: { "application/json": { schema: errorResponseSchema } } },
  },
});
