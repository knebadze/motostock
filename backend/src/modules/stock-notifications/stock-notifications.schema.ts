import { z } from "zod";
import { registry } from "../../docs/registry.js";

export const createStockNotificationSchema = registry.register(
  "CreateStockNotificationInput",
  z.object({
    productVariantId: z.int().positive().max(2147483647),
    email: z.email().trim().toLowerCase().max(254),
    // The storefront language the alert email is sent in.
    locale: z.enum(["ka", "en", "ru"]),
    // Spam trap (frontend HoneypotField) — must stay empty.
    website: z.string().max(500).optional(),
  }),
);
export type CreateStockNotificationInput = z.infer<typeof createStockNotificationSchema>;
