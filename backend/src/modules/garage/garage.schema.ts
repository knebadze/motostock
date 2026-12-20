import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { vehicleCatalogResponseSchema } from "../vehicle-catalog/vehicle-catalog.schema.js";

export const createGarageVehicleSchema = registry.register(
  "CreateGarageVehicleInput",
  z.object({
    vehicleCatalogId: z.int().positive(),
    year: z.int().min(1900).max(2100).openapi({ example: 2022 }),
    vin: z.string().trim().max(32).nullable().optional().openapi({ example: "JTHBP5C2XA5034185" }),
  }),
);
export type CreateGarageVehicleInput = z.infer<typeof createGarageVehicleSchema>;

export const updateGarageVehicleSchema = createGarageVehicleSchema;

// A guest's cookie garage handed over right after they sign in (frontend
// GuestGarageClaimer) — catalog entry + year only, like the cookie holds.
export const importGarageVehiclesSchema = registry.register(
  "ImportGarageVehiclesInput",
  z.object({
    vehicles: z
      .array(z.object({ vehicleCatalogId: z.int().positive(), year: z.int().min(1900).max(2100) }))
      .min(1)
      .max(10),
  }),
);
export type ImportGarageVehiclesInput = z.infer<typeof importGarageVehiclesSchema>;
export type UpdateGarageVehicleInput = z.infer<typeof updateGarageVehicleSchema>;

export const garageVehicleIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

// Admin-scoped garage routes (workshop "+ ტრანსპორტის დამატება" for any
// customer, walk-in or registered) — see garage.routes.ts.
export const garageUserIdParamSchema = z.object({
  userId: z.coerce.number().int().positive(),
});

export const garageVehicleResponseSchema = registry.register(
  "GarageVehicle",
  z.object({
    id: z.int().openapi({ example: 1 }),
    year: z.int(),
    vin: z.string().nullable(),
    imageUrl: z.string().nullable(),
    // The customer's main vehicle (at most one).
    isPrimary: z.boolean(),
    // Latest workshop service record's date (null = none yet).
    lastServiceAt: z.iso.datetime().nullable(),
    vehicleCatalog: vehicleCatalogResponseSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);
