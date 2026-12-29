import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import { getClientIp } from "../../lib/request-ip.js";
import { previewCheckout, placeOrder } from "./orders.service.js";
import {
  listMyOrders,
  getMyOrder,
  reorderOrder,
  listAllOrders,
  getAnyOrder,
  getMyOrderInvoicePdf,
  getAnyOrderInvoicePdf,
  getAnyOrderPackingSlipPdf,
} from "./orders-query.service.js";
import { updateOrderStatus, retryOrderFinaSync, resolveOrderFinaSync, setOrderTrackingNumber } from "./orders-admin.service.js";
import type { ResolveFinaPushInput } from "./orders.schema.js";
import type {
  CheckoutInput,
  DownloadInvoiceQuery,
  ListOrdersQuery,
  UpdateOrderStatusInput,
  UpdateOrderTrackingInput,
} from "./orders.schema.js";
import {
  countOpenOrderRequests,
  createOrderRequest,
  listOrderRequests,
  resolveOrderRequest,
} from "./order-requests.service.js";
import type {
  CreateOrderRequestInput,
  ListOrderRequestsQuery,
  ResolveOrderRequestInput,
} from "./orders.schema.js";

// requireAuth (see orders.routes.ts) guarantees req.user is set before any
// handler here runs — this is just the narrow structural read of it.
function requireUserId(req: Pick<Request, "user">): number {
  if (!req.user) {
    throw new ApiError(401, "Not authenticated", "NOT_AUTHENTICATED");
  }
  return req.user.sub;
}

export async function preview(req: Request<unknown, unknown, CheckoutInput>, res: Response) {
  const result = await previewCheckout(requireUserId(req), req.body);
  res.status(200).json(result);
}

export async function checkout(req: Request<unknown, unknown, CheckoutInput>, res: Response) {
  const order = await placeOrder(
    requireUserId(req),
    req.body,
    getClientIp(req as unknown as Request),
  );
  res.status(201).json({ order });
}

export async function list(req: Request, res: Response) {
  const orders = await listMyOrders(requireUserId(req));
  res.status(200).json({ orders });
}

export async function getOne(req: Request, res: Response) {
  const order = await getMyOrder(requireUserId(req), Number(req.params.id));
  res.status(200).json({ order });
}

export async function downloadInvoice(
  req: Request<{ id: string }, unknown, unknown, DownloadInvoiceQuery>,
  res: Response,
) {
  const { buffer, filename } = await getMyOrderInvoicePdf(
    requireUserId(req),
    Number(req.params.id),
    req.query.locale ?? "ka",
  );
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
}

// Staff print views — `inline` (not `attachment` like the customer download
// above) so the PDF opens in a browser tab ready to print.
function sendInlinePdf(res: Response, { buffer, filename }: { buffer: Buffer; filename: string }) {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
  res.status(200).send(buffer);
}

export async function downloadAnyInvoice(
  req: Request<{ id: string }, unknown, unknown, DownloadInvoiceQuery>,
  res: Response,
) {
  sendInlinePdf(res, await getAnyOrderInvoicePdf(Number(req.params.id), req.query.locale ?? "ka"));
}

export async function downloadAnyPackingSlip(req: Request<{ id: string }>, res: Response) {
  sendInlinePdf(res, await getAnyOrderPackingSlipPdf(Number(req.params.id)));
}

export async function reorder(req: Request, res: Response) {
  const result = await reorderOrder(requireUserId(req), Number(req.params.id));
  res.status(200).json(result);
}

// Admin-only — requireRole(ROLES.ADMIN) gates both routes (see orders.routes.ts).
export async function listAll(
  req: Request<unknown, unknown, unknown, ListOrdersQuery>,
  res: Response,
) {
  const { orders, total, page, pageSize } = await listAllOrders(req.query);
  res.status(200).json({ orders, total, page, pageSize });
}

export async function getAny(req: Request, res: Response) {
  const order = await getAnyOrder(Number(req.params.id));
  res.status(200).json({ order });
}

export async function updateStatus(
  req: Request<{ id: string }, unknown, UpdateOrderStatusInput>,
  res: Response,
) {
  const order = await updateOrderStatus(
    Number(req.params.id),
    req.body.statusId,
    req.body.cancellationReasonId,
    req.body.cancellationNote,
    requireUserId(req),
    req.body.trackingNumber,
    req.body.missingOrderItemIds,
  );
  res.status(200).json({ order });
}

export async function updateTracking(
  req: Request<{ id: string }, unknown, UpdateOrderTrackingInput>,
  res: Response,
) {
  const order = await setOrderTrackingNumber(Number(req.params.id), req.body.trackingNumber);
  res.status(200).json({ order });
}

export async function createRequest(
  req: Request<{ id: string }, unknown, CreateOrderRequestInput>,
  res: Response,
) {
  const order = await createOrderRequest(requireUserId(req), Number(req.params.id), req.body);
  res.status(201).json({ order });
}

export async function listRequests(req: Request, res: Response) {
  res.status(200).json(await listOrderRequests(req.query as ListOrderRequestsQuery));
}

export async function countOpenRequests(_req: Request, res: Response) {
  const count = await countOpenOrderRequests();
  res.status(200).json({ count });
}

export async function resolveRequest(
  req: Request<{ requestId: string }, unknown, ResolveOrderRequestInput>,
  res: Response,
) {
  const request = await resolveOrderRequest(Number(req.params.requestId), requireUserId(req), req.body.adminNote);
  res.status(200).json({ request });
}

export async function retryFinaSync(req: Request, res: Response) {
  const order = await retryOrderFinaSync(Number(req.params.id));
  res.status(200).json({ order });
}

export async function resolveFinaSync(req: Request, res: Response) {
  const order = await resolveOrderFinaSync(Number(req.params.id), req.body as ResolveFinaPushInput);
  res.status(200).json({ order });
}
