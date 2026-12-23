import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { phoneField } from "../../lib/phone.js";

// IN_PROGRESS: picked up by staff, not finished — still in the active list.
export const callbackRequestStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]);
// Which public form it came from (the inbox's type filter/label).
export const callbackRequestKindSchema = z.enum(["LISTING_CALLBACK", "WORKSHOP", "TOW_TRUCK", "SPECIAL_ORDER"]);

// The forms' spam trap (frontend HoneypotField) — empty from a real
// visitor; anything in it marks a bot (see the routes' dropBotSubmission).
const honeypotField = z.string().max(500).optional();

export const createCallbackRequestSchema = registry.register(
  "CreateCallbackRequestInput",
  z
  .object({
    // What it's about — exactly one: a listing's "call me back", or a
    // garage vehicle booked for the workshop (from the garage pages).
    vehicleListingId: z.int().positive().optional(),
    workshopVehicle: z
      .object({ vehicleCatalogId: z.int().positive(), year: z.int().min(1900).max(2100) })
      .optional(),
    name: z.string().trim().min(2).max(100),
    phone: phoneField,
    website: honeypotField,
    preferredTime: z.string().trim().max(100).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((input) => (input.vehicleListingId != null) !== (input.workshopVehicle != null), {
    message: "მიუთითეთ ან განცხადება, ან სახელოსნოს ტექნიკა",
  }),
);
export type CreateCallbackRequestInput = z.infer<typeof createCallbackRequestSchema>;

// The /special-order form — multipart (it carries photos), so every field
// arrives as a string. A product name, a link/code or a comment is needed
// (a photo plus a description is enough — no link required). The vehicle
// fields are optional.
export const createSpecialOrderRequestSchema = z
  .object({
    productName: z.string().trim().max(200).optional(),
    productLink: z.string().trim().max(500).optional(),
    vehicleBrand: z.string().trim().max(60).optional(),
    vehicleModel: z.string().trim().max(60).optional(),
    vehicleYear: z.string().trim().regex(/^(\d{4})?$/, "წელი უნდა იყოს 4 ციფრი").optional(),
    description: z.string().trim().max(2000).optional(),
    name: z.string().trim().min(2).max(100),
    phone: phoneField,
    website: honeypotField,
  })
  .refine((input) => Boolean(input.productName) || Boolean(input.productLink) || Boolean(input.description), {
    message: "მიუთითეთ პროდუქტის დასახელება, ბმული/კოდი ან აღწერა",
  });
export type CreateSpecialOrderRequestInput = z.infer<typeof createSpecialOrderRequestSchema>;

// The /service page's booking form (and the header's "სერვისზე ჩაწერა"
// button, which opens it) — multipart (it carries photos), so every field
// arrives as a string. A service type or a comment is needed.
export const createWorkshopBookingSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    phone: phoneField,
    website: honeypotField,
    // A vehicle type — a category under the transport root.
    vehicleCategoryId: z.coerce.number().int().positive().optional(),
    // Make and model, free text ("Yamaha MT-07").
    vehicleModel: z.string().trim().max(120).optional(),
    serviceTypeId: z.coerce.number().int().positive().optional(),
    preferredDate: z.iso.date().optional(),
    preferredTime: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((input) => input.serviceTypeId != null || Boolean(input.note), {
    message: "აირჩიეთ მომსახურება ან აღწერეთ, რა სჭირდება ტექნიკას",
  });
export type CreateWorkshopBookingInput = z.infer<typeof createWorkshopBookingSchema>;

// The /tow-truck form: the route and what's being carried. Staff call back
// to agree price and time.
export const createTowTruckRequestSchema = registry.register(
  "CreateTowTruckRequestInput",
  z.object({
    from: z.string().trim().min(2).max(300),
    to: z.string().trim().min(2).max(300),
    // A vehicle type — a category under the transport root.
    vehicleCategoryId: z.int().positive(),
    name: z.string().trim().min(2).max(100),
    phone: phoneField,
    website: honeypotField,
    // The customer's current position, shared from the browser — staff get
    // a map link.
    location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
    note: z.string().trim().max(1000).optional(),
  }),
);
export type CreateTowTruckRequestInput = z.infer<typeof createTowTruckRequestSchema>;

export const callbackRequestIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const callbackRequestImageParamSchema = z.object({
  id: z.coerce.number().int().positive().max(2147483647),
  index: z.coerce.number().int().min(0).max(9),
});

export const listCallbackRequestsQuerySchema = z.object({
  // OPEN = the active list (OPEN + IN_PROGRESS, unpaged); RESOLVED = paged history.
  status: z.enum(["OPEN", "RESOLVED"]).optional(),
  kind: callbackRequestKindSchema.optional(),
  // Resolved history only (open requests always come back in full).
  page: z.coerce.number().int().positive().max(100000).optional(),
});
export type ListCallbackRequestsQuery = z.infer<typeof listCallbackRequestsQuerySchema>;

export const resolveCallbackRequestSchema = registry.register(
  "ResolveCallbackRequestInput",
  z.object({ adminNote: z.string().trim().max(1000).optional() }),
);
export type ResolveCallbackRequestInput = z.infer<typeof resolveCallbackRequestSchema>;

// "Taking it" (OPEN → IN_PROGRESS), with an optional note for colleagues.
export const markCallbackRequestInProgressSchema = registry.register(
  "MarkCallbackRequestInProgressInput",
  z.object({ adminNote: z.string().trim().max(1000).optional() }),
);
export type MarkCallbackRequestInProgressInput = z.infer<typeof markCallbackRequestInProgressSchema>;

export const callbackRequestResponseSchema = registry.register(
  "CallbackRequest",
  z.object({
    id: z.int(),
    kind: callbackRequestKindSchema,
    itemTitle: z.string(),
    // null once the listing was deleted.
    vehicleListing: z.object({ id: z.int() }).nullable(),
    name: z.string(),
    phone: z.string(),
    preferredTime: z.string().nullable(),
    note: z.string().nullable(),
    // Special-order requests only (null / empty otherwise).
    productLink: z.string().nullable(),
    imageUrls: z.array(z.string()),
    status: callbackRequestStatusSchema,
    adminNote: z.string().nullable(),
    createdAt: z.iso.datetime(),
    resolvedAt: z.iso.datetime().nullable(),
    resolvedBy: z.object({ firstName: z.string(), lastName: z.string() }).nullable(),
  }),
);
