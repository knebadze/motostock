import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { specialOfferClickRateLimit, uploadRateLimit } from "../../middleware/rateLimit.middleware.js";
import { imageUpload } from "../../middleware/upload.middleware.js";
import { registry } from "../../docs/registry.js";
import { errorResponseSchema } from "../../docs/schemas.js";
import { ROLES } from "../../lib/roles.js";
import * as specialOffersController from "./special-offers.controller.js";
import {
  createSpecialOfferSchema,
  reorderSpecialOffersSchema,
  specialOfferIdParamSchema,
  specialOfferResponseSchema,
  updateSpecialOfferSchema,
} from "./special-offers.schema.js";

export const specialOffersRouter = Router();

// Public — the homepage SPECIAL_OFFERS section (live offers only).
specialOffersRouter.get("/public", specialOffersController.listPublic);
// Public click counter (fire-and-forget from the storefront card).
specialOffersRouter.post(
  "/:id/click",
  specialOfferClickRateLimit,
  validate(specialOfferIdParamSchema, "params"),
  specialOffersController.recordClick,
);

specialOffersRouter.use(requireAuth, requireRole(ROLES.ADMIN));

specialOffersRouter.get("/", specialOffersController.list);
specialOffersRouter.post("/", validate(createSpecialOfferSchema), specialOffersController.create);
specialOffersRouter.put("/order", validate(reorderSpecialOffersSchema), specialOffersController.reorder);
specialOffersRouter.patch(
  "/:id",
  validate(specialOfferIdParamSchema, "params"),
  validate(updateSpecialOfferSchema),
  specialOffersController.update,
);
specialOffersRouter.post(
  "/:id/image",
  uploadRateLimit,
  validate(specialOfferIdParamSchema, "params"),
  imageUpload().single("image"),
  specialOffersController.uploadImage,
);
specialOffersRouter.post(
  "/:id/wide-image",
  uploadRateLimit,
  validate(specialOfferIdParamSchema, "params"),
  imageUpload().single("image"),
  specialOffersController.uploadWideImage,
);
specialOffersRouter.delete("/:id", validate(specialOfferIdParamSchema, "params"), specialOffersController.remove);

const security = [{ cookieAuth: [] }];
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const listResponse = z.object({ items: z.array(specialOfferResponseSchema) });
const itemResponse = z.object({ item: specialOfferResponseSchema });
const notFound = { description: "Not found", content: json(errorResponseSchema) };

registry.registerPath({
  method: "get",
  path: "/special-offers/public",
  tags: ["SpecialOffers"],
  summary: "Live special offers in display order (optional ?limit=), public",
  request: { query: z.object({ limit: z.coerce.number().int().positive().max(50).optional() }) },
  responses: { 200: { description: "List", content: json(listResponse) } },
});
registry.registerPath({
  method: "post",
  path: "/special-offers/{id}/click",
  tags: ["SpecialOffers"],
  summary: "Count one storefront click on a live offer, public",
  request: { params: specialOfferIdParamSchema },
  responses: { 204: { description: "Counted (or ignored for an offer that isn't live)" } },
});
registry.registerPath({
  method: "get",
  path: "/special-offers",
  tags: ["SpecialOffers"],
  summary: "List every special offer (admin)",
  security,
  responses: { 200: { description: "List", content: json(listResponse) } },
});
registry.registerPath({
  method: "post",
  path: "/special-offers",
  tags: ["SpecialOffers"],
  summary: "Create a special offer",
  security,
  request: { body: { content: json(createSpecialOfferSchema) } },
  responses: { 201: { description: "Created", content: json(itemResponse) } },
});
registry.registerPath({
  method: "put",
  path: "/special-offers/order",
  tags: ["SpecialOffers"],
  summary: "Reorder special offers",
  security,
  request: { body: { content: json(reorderSpecialOffersSchema) } },
  responses: { 200: { description: "Reordered", content: json(listResponse) } },
});
registry.registerPath({
  method: "patch",
  path: "/special-offers/{id}",
  tags: ["SpecialOffers"],
  summary: "Update a special offer",
  security,
  request: { params: specialOfferIdParamSchema, body: { content: json(updateSpecialOfferSchema) } },
  responses: { 200: { description: "Updated", content: json(itemResponse) }, 404: notFound },
});
for (const [path, summary] of [
  ["/special-offers/{id}/image", "Upload the half-row card image (multipart field: image)"],
  ["/special-offers/{id}/wide-image", "Upload the full-row wide image (multipart field: image)"],
] as const) {
  registry.registerPath({
    method: "post",
    path,
    tags: ["SpecialOffers"],
    summary,
    security,
    request: { params: specialOfferIdParamSchema },
    responses: { 200: { description: "Updated", content: json(itemResponse) }, 404: notFound },
  });
}
registry.registerPath({
  method: "delete",
  path: "/special-offers/{id}",
  tags: ["SpecialOffers"],
  summary: "Delete a special offer",
  security,
  request: { params: specialOfferIdParamSchema },
  responses: { 204: { description: "Deleted" }, 404: notFound },
});
