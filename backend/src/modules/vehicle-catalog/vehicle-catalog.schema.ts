import { z } from "zod";
import { registry } from "../../docs/registry.js";
import { localizedStringSchema } from "../../lib/localized.js";
import { lookupItemResponseSchema } from "../lookups/lookups.schema.js";
import { adminFiltersQuerySchema } from "../filters/filter-request.schema.js";

const optionalPositiveInt = z.int().positive().nullable().optional();
const optionalYear = z.int().min(1900).max(2100).nullable().optional();
const optionalDescription = z.string().max(5000).nullable().optional();
const optionalBoolean = z.boolean().nullable().optional();
const optionalPositiveDecimal = z.coerce.number().positive().nullable().optional();
// oilCapacityLiters is DECIMAL(4,2) — capped so an out-of-range value is a
// 400, not a DB numeric-overflow 500.
const optionalOilCapacity = z.coerce.number().positive().max(99.99).nullable().optional();

const vehicleCatalogShape = z.object({
  brandId: z.int().positive(),
  modelId: z.int().positive(),
  variant: z.string().trim().max(120).optional(),
  yearFrom: optionalYear,
  yearTo: optionalYear,
  engineVolumeCc: optionalPositiveInt,
  enginePowerHp: optionalPositiveInt,
  cylinderCount: optionalPositiveInt,
  gearCount: optionalPositiveInt,
  seatCount: optionalPositiveInt,
  weightKg: optionalPositiveInt,
  seatHeightMm: optionalPositiveInt,
  fuelTankLiters: optionalPositiveDecimal,
  oilCapacityLiters: optionalOilCapacity,
  topSpeedKmh: optionalPositiveInt,
  hasAbs: optionalBoolean,
  fuelTypeId: optionalPositiveInt,
  transmissionTypeId: optionalPositiveInt,
  coolingTypeId: optionalPositiveInt,
  finalDriveTypeId: optionalPositiveInt,
  driveTypeId: optionalPositiveInt,
  startTypeId: optionalPositiveInt,
  powertrainTypeId: optionalPositiveInt,
  motorPowerWatt: optionalPositiveInt,
  batteryCapacityWh: optionalPositiveInt,
  rangeKm: optionalPositiveInt,
  chargingTimeMinutes: optionalPositiveInt,
  hasLockingDifferential: optionalBoolean,
  descriptionKa: optionalDescription,
  descriptionEn: optionalDescription,
  descriptionRu: optionalDescription,
});

function assertYearRangeIsValid(
  data: { yearFrom?: number | null; yearTo?: number | null },
  ctx: z.RefinementCtx,
) {
  if (data.yearFrom != null && data.yearTo != null && data.yearFrom > data.yearTo) {
    ctx.addIssue({
      code: "custom",
      message: "'წელი (დან)' არ უნდა აღემატებოდეს 'წელი (მდე)'-ს",
      path: ["yearTo"],
    });
  }
}

const partialVehicleCatalogShape = vehicleCatalogShape.partial();

export const createVehicleCatalogSchema = registry.register(
  "CreateVehicleCatalogInput",
  vehicleCatalogShape.superRefine(assertYearRangeIsValid),
);
export type CreateVehicleCatalogInput = z.infer<typeof vehicleCatalogShape>;

export const updateVehicleCatalogSchema = registry.register(
  "UpdateVehicleCatalogInput",
  partialVehicleCatalogShape.superRefine(assertYearRangeIsValid),
);
export type UpdateVehicleCatalogInput = z.infer<typeof partialVehicleCatalogShape>;

export const vehicleCatalogIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

// page/pageSize are both optional and, unlike error-logs' always-on
// pagination, only trigger true server-side pagination when at least one is
// present (see listVehicleCatalog) — this endpoint is also read unbounded by
// many full-list callers (fitment pickers, garage, homepage, compatibility,
// vehicle-listings/product admin forms), which must keep getting every row.
// No `.default()` for the same reason as error-logs.schema.ts: an
// output key zod infers as required-but-defaulted breaks Express's route
// handler overload resolution against the default ParsedQs query type.
export const vehicleCatalogListQuerySchema = z.object({
  adminFilters: adminFiltersQuerySchema,
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});
export type VehicleCatalogListQuery = z.infer<typeof vehicleCatalogListQuerySchema>;

const namedRefSchema = z.object({ id: z.int(), name: localizedStringSchema, slug: z.string() });
const brandModelRefSchema = z.object({ id: z.int(), name: z.string(), slug: z.string() });

const submitterRefSchema = z.object({ id: z.int(), name: z.string() });

// Reduced, non-admin-facing schema — a logged-in customer submitting a
// vehicle their garage flow couldn't find in the catalog. Deliberately a
// separate schema from `createVehicleCatalogSchema` (not just a subset
// picked client-side) so the backend itself enforces which fields a
// non-admin submission can set, regardless of what a direct API call sends.
// `yearFrom`/`yearTo` describe the model generation being cataloged (same
// meaning as the admin form's fields) — `year` is the specific year of the
// caller's own vehicle, which the service validates against that range and
// stores separately on their GarageVehicle row.
export const submitVehicleCatalogSchema = registry.register(
  "SubmitVehicleCatalogInput",
  z
    .object({
      brandId: z.int().positive(),
      modelId: z.int().positive(),
      variant: z.string().trim().max(120).optional(),
      yearFrom: optionalYear,
      yearTo: optionalYear,
      year: z.int().min(1900).max(2100).openapi({ example: 2022 }),
      vin: z.string().trim().max(32).nullable().optional().openapi({ example: "JTHBP5C2XA5034185" }),
      engineVolumeCc: optionalPositiveInt,
      enginePowerHp: optionalPositiveInt,
      fuelTypeId: optionalPositiveInt,
      transmissionTypeId: optionalPositiveInt,
    })
    .superRefine(assertYearRangeIsValid),
);
export type SubmitVehicleCatalogInput = z.infer<typeof submitVehicleCatalogSchema>;

const bulkImportRowResultSchema = z.object({
  row: z.int(),
  status: z.enum(["created", "error"]),
  message: z.string().nullable(),
  id: z.int().nullable(),
});

export const bulkImportVehicleCatalogResponseSchema = registry.register(
  "BulkImportVehicleCatalogResult",
  z.object({
    totalRows: z.int(),
    createdCount: z.int(),
    errorCount: z.int(),
    results: z.array(bulkImportRowResultSchema),
  }),
);

// Lean picker shape — GET /vehicle-catalog/options. Every "pick a vehicle"
// UI (homepage vehicle search, garage, checkout compatibility, admin fitment/
// listing/service-history pickers) only reads these fields, yet used to load
// the full entry (30+ spec columns, three descriptions, eight joins) for the
// whole catalog.
export const vehicleCatalogOptionResponseSchema = registry.register(
  "VehicleCatalogOption",
  z.object({
    id: z.int(),
    category: namedRefSchema,
    brand: brandModelRefSchema,
    model: brandModelRefSchema,
    variant: z.string(),
    yearFrom: z.int().nullable(),
    yearTo: z.int().nullable(),
  }),
);

export const vehicleCatalogResponseSchema = registry.register(
  "VehicleCatalog",
  z.object({
    id: z.int().openapi({ example: 1 }),
    category: namedRefSchema,
    brand: brandModelRefSchema,
    model: brandModelRefSchema,
    submittedBy: submitterRefSchema.nullable(),
    variant: z.string(),
    // How many garages hold this catalog entry — ranks the garage/vehicle
    // pickers (see garage.repository.ts's popularity bump).
    popularity: z.int(),
    yearFrom: z.int().nullable(),
    yearTo: z.int().nullable(),
    engineVolumeCc: z.int().nullable(),
    enginePowerHp: z.int().nullable(),
    cylinderCount: z.int().nullable(),
    gearCount: z.int().nullable(),
    seatCount: z.int().nullable(),
    weightKg: z.int().nullable(),
    seatHeightMm: z.int().nullable(),
    fuelTankLiters: z.number().nullable(),
    oilCapacityLiters: z.number().nullable(),
    topSpeedKmh: z.int().nullable(),
    hasAbs: z.boolean().nullable(),
    fuelType: lookupItemResponseSchema.nullable(),
    transmissionType: lookupItemResponseSchema.nullable(),
    coolingType: lookupItemResponseSchema.nullable(),
    finalDriveType: lookupItemResponseSchema.nullable(),
    driveType: lookupItemResponseSchema.nullable(),
    startType: lookupItemResponseSchema.nullable(),
    powertrainType: lookupItemResponseSchema.nullable(),
    motorPowerWatt: z.int().nullable(),
    batteryCapacityWh: z.int().nullable(),
    rangeKm: z.int().nullable(),
    chargingTimeMinutes: z.int().nullable(),
    hasLockingDifferential: z.boolean().nullable(),
    imageUrl: z.string().nullable(),
    descriptionKa: z.string().nullable(),
    descriptionEn: z.string().nullable(),
    descriptionRu: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);

// Admin catalog picker (product fitment): a server-side search over the
// cached option list, a page of matches at a time — instead of embedding
// all ~3,500 options (~1 MB) in the product page. `ids` (comma-separated)
// instead returns those entries, for labeling ones already chosen.
export const vehicleCatalogOptionSearchQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  ids: z
    .string()
    .regex(/^\d+(,\d+)*$/)
    .transform((value) => value.split(",").map(Number))
    .optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});
export type VehicleCatalogOptionSearchQuery = z.infer<typeof vehicleCatalogOptionSearchQuerySchema>;

// GET /vehicle-catalog/public/by-ids?ids=1,2,3 — a guest garage cookie
// holds at most a handful of vehicles.
export const vehicleCatalogByIdsQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => [...new Set(value.split(",").map(Number))])
    .pipe(z.array(z.int().positive()).min(1).max(10)),
});
