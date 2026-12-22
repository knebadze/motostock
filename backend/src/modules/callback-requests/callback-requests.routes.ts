import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { callbackRequestRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ApiError } from "../../lib/ApiError.js";
import { ROLES } from "../../lib/roles.js";
import {
  callbackRequestIdParamSchema,
  callbackRequestResponseSchema,
  createCallbackRequestSchema,
  createSpecialOrderRequestSchema,
  createTowTruckRequestSchema,
  createWorkshopBookingSchema,
  listCallbackRequestsQuerySchema,
  resolveCallbackRequestSchema,
  type CreateCallbackRequestInput,
  type CreateSpecialOrderRequestInput,
  type CreateTowTruckRequestInput,
  type CreateWorkshopBookingInput,
  type ListCallbackRequestsQuery,
  type ResolveCallbackRequestInput,
} from "./callback-requests.schema.js";
import {
  countOpenCallbackRequests,
  createCallbackRequest,
  createSpecialOrderRequest,
  createTowTruckRequest,
  createWorkshopBooking,
  listCallbackRequests,
  resolveCallbackRequest,
} from "./callback-requests.service.js";

export const callbackRequestsRouter = Router();

// Public (guests are the main audience). Its own tight limiter: anonymous
// and it emails staff.
callbackRequestsRouter.post(
  "/",
  callbackRequestRateLimit,
  validate(createCallbackRequestSchema),
  async (req: Request<unknown, unknown, CreateCallbackRequestInput>, res: Response) => {
    const result = await createCallbackRequest(req.body);
    res.status(201).json(result);
  },
);

// Public: the /special-order page's form — multipart, up to 3 photos (5 MB
// each, images only). Same tight limiter as the callback form.
callbackRequestsRouter.post(
  "/special-order",
  callbackRequestRateLimit,
  imageUpload().array("images", 3),
  validate(createSpecialOrderRequestSchema),
  async (req: Request<unknown, unknown, CreateSpecialOrderRequestInput>, res: Response) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const result = await createSpecialOrderRequest(req.body, files);
    res.status(201).json(result);
  },
);

// Public: the workshop booking form (/service) — multipart, up to 3 photos
// (5 MB each, images only). Same tight limiter.
callbackRequestsRouter.post(
  "/workshop-booking",
  callbackRequestRateLimit,
  imageUpload().array("images", 3),
  validate(createWorkshopBookingSchema),
  async (req: Request<unknown, unknown, CreateWorkshopBookingInput>, res: Response) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const result = await createWorkshopBooking(req.body, files);
    res.status(201).json(result);
  },
);

// Public: the /tow-truck page's form. Same tight limiter.
callbackRequestsRouter.post(
  "/tow-truck",
  callbackRequestRateLimit,
  validate(createTowTruckRequestSchema),
  async (req: Request<unknown, unknown, CreateTowTruckRequestInput>, res: Response) => {
    const result = await createTowTruckRequest(req.body);
    res.status(201).json(result);
  },
);

// Staff inbox — per-route auth (the public POST above shares the prefix).
callbackRequestsRouter.get(
  "/",
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(listCallbackRequestsQuerySchema, "query"),
  async (req: Request, res: Response) => {
    const requests = await listCallbackRequests(req.query as ListCallbackRequestsQuery);
    res.status(200).json({ requests });
  },
);
callbackRequestsRouter.get(
  "/open-count",
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  async (_req: Request, res: Response) => {
    res.status(200).json({ count: await countOpenCallbackRequests() });
  },
);
callbackRequestsRouter.patch(
  "/:id/resolve",
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.OPERATOR),
  validate(callbackRequestIdParamSchema, "params"),
  validate(resolveCallbackRequestSchema),
  async (req: Request<{ id: string }, unknown, ResolveCallbackRequestInput>, res: Response) => {
    if (!req.user) throw new ApiError(401, "Not authenticated", "NOT_AUTHENTICATED");
    const request = await resolveCallbackRequest(Number(req.params.id), req.user.sub, req.body.adminNote);
    res.status(200).json({ request });
  },
);

const security = [{ cookieAuth: [] }];

registry.registerPath({
  method: "post",
  path: "/callback-requests",
  tags: ["CallbackRequests"],
  summary: "Ask the shop to call back about a listing (public; notifies staff)",
  request: { body: { content: { "application/json": { schema: createCallbackRequestSchema } } } },
  responses: {
    201: { description: "Sent", content: { "application/json": { schema: z.object({ id: z.int() }) } } },
    404: { description: "Listing not found", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "get",
  path: "/callback-requests",
  tags: ["CallbackRequests"],
  summary: "Callback requests inbox (admin/operator)",
  security,
  request: { query: listCallbackRequestsQuerySchema },
  responses: {
    200: {
      description: "Requests, newest first",
      content: { "application/json": { schema: z.object({ requests: z.array(callbackRequestResponseSchema) }) } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/callback-requests/open-count",
  tags: ["CallbackRequests"],
  summary: "Open callback requests count (admin/operator)",
  security,
  responses: {
    200: { description: "Count", content: { "application/json": { schema: z.object({ count: z.int() }) } } },
  },
});

registry.registerPath({
  method: "patch",
  path: "/callback-requests/{id}/resolve",
  tags: ["CallbackRequests"],
  summary: "Mark a callback request handled (admin/operator)",
  security,
  request: {
    params: callbackRequestIdParamSchema,
    body: { content: { "application/json": { schema: resolveCallbackRequestSchema } } },
  },
  responses: {
    200: {
      description: "Resolved",
      content: { "application/json": { schema: z.object({ request: callbackRequestResponseSchema }) } },
    },
    409: { description: "Already resolved", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/callback-requests/special-order",
  tags: ["CallbackRequests"],
  summary: "Special-order request from the /special-order page (public, multipart, up to 3 photos)",
  request: {
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({
            productLink: z.string().optional(),
            description: z.string().optional(),
            name: z.string(),
            phone: z.string(),
            images: z.array(z.string().openapi({ format: "binary" })).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: z.object({ id: z.int() }) } } },
    400: { description: "Invalid input", content: { "application/json": { schema: errorResponseSchema } } },
  },
});

registry.registerPath({
  method: "post",
  path: "/callback-requests/tow-truck",
  tags: ["CallbackRequests"],
  summary: "Tow-truck request from the /tow-truck page (public)",
  request: { body: { content: { "application/json": { schema: createTowTruckRequestSchema } } } },
  responses: {
    201: { description: "Created", content: { "application/json": { schema: z.object({ id: z.int() }) } } },
    400: { description: "Invalid input", content: { "application/json": { schema: errorResponseSchema } } },
  },
});
