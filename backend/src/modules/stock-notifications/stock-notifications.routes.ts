import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { logger } from "../../lib/logger.js";
import { stockNotificationRateLimit } from "../../middleware/rateLimit.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { createStockNotificationSchema, type CreateStockNotificationInput } from "./stock-notifications.schema.js";
import { subscribeToStockNotification } from "./stock-notifications.service.js";

export const stockNotificationsRouter = Router();

// Public — "notify me when it's back in stock" on an out-of-stock variant
// (guests included; only an email is needed).
stockNotificationsRouter.post(
  "/",
  stockNotificationRateLimit,
  validate(createStockNotificationSchema),
  async (req: Request<unknown, unknown, CreateStockNotificationInput>, res: Response) => {
    // Honeypot filled → a bot: answer like a success, store nothing.
    if (req.body.website?.trim()) {
      logger.warn("Stock notification honeypot triggered — dropped");
      res.status(201).json({ ok: true });
      return;
    }
    await subscribeToStockNotification(req.body);
    res.status(201).json({ ok: true });
  },
);

registry.registerPath({
  method: "post",
  path: "/stock-notifications",
  tags: ["StockNotifications"],
  summary: "Ask to be emailed when an out-of-stock product variant is back in stock (public)",
  request: { body: { content: { "application/json": { schema: createStockNotificationSchema } } } },
  responses: {
    201: { description: "Subscribed", content: { "application/json": { schema: z.object({ ok: z.boolean() }) } } },
    404: { description: "Variant not found", content: { "application/json": { schema: errorResponseSchema } } },
    409: { description: "Already in stock", content: { "application/json": { schema: errorResponseSchema } } },
    429: { description: "Too many subscriptions", content: { "application/json": { schema: errorResponseSchema } } },
  },
});
