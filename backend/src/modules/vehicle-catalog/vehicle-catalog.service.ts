import type { z } from "zod";
import { getVehicleFitmentDisabledCategoryIds } from "../categories/categories.service.js";
import type { Expect, ResponseMatches } from "../../lib/response-contract.js";
import type { vehicleCatalogOptionResponseSchema } from "./vehicle-catalog.schema.js";
import { ApiError } from "../../lib/ApiError.js";
import { isForeignKeyViolation, runUniqueCheckedWrite } from "../../lib/prismaErrors.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { brandsRepository } from "../brands/brands.repository.js";
import { modelsRepository } from "../models/models.repository.js";
import { getLookupDelegate, type LookupType } from "../lookups/lookups.registry.js";
import { lookupsRepository } from "../lookups/lookups.repository.js";
import { applyVehicleCatalogAdminFilters } from "../filters/vehicle-catalog/vehicle-catalog-filter-registry.js";
import { resolvePage } from "../../lib/pagination.js";
import { vehicleCatalogRepository } from "./vehicle-catalog.repository.js";
import { cache } from "../../lib/cache.js";
import {
  VEHICLE_CATALOG_OPTIONS_CACHE_KEY,
  invalidateVehicleCatalogOptions,
} from "./vehicle-catalog-options-cache.js";
import type {
  CreateVehicleCatalogInput,
  SubmitVehicleCatalogInput,
  UpdateVehicleCatalogInput,
  VehicleCatalogListQuery,
} from "./vehicle-catalog.schema.js";
import { prisma } from "../../config/prisma.js";
import { garageRepository } from "../garage/garage.repository.js";

type NamedRefRow = { id: number; nameKa: string; nameEn: string; nameRu: string; slug: string };
type BrandModelRefRow = { id: number; name: string; slug: string };
type LookupRow = { id: number; key: string; nameKa: string; nameEn: string; nameRu: string } | null;
type SubmitterRow = { id: number; firstName: string; lastName: string } | null;

type VehicleCatalogRow = {
  id: number;
  brand: BrandModelRefRow;
  model: BrandModelRefRow & { category: NamedRefRow };
  submittedBy: SubmitterRow;
  variant: string;
  yearFrom: number | null;
  yearTo: number | null;
  engineVolumeCc: number | null;
  enginePowerHp: number | null;
  cylinderCount: number | null;
  gearCount: number | null;
  seatCount: number | null;
  weightKg: number | null;
  seatHeightMm: number | null;
  fuelTankLiters: { toString(): string } | null;
  oilCapacityLiters: { toString(): string } | null;
  topSpeedKmh: number | null;
  hasAbs: boolean | null;
  fuelType: LookupRow;
  transmissionType: LookupRow;
  coolingType: LookupRow;
  finalDriveType: LookupRow;
  driveType: LookupRow;
  startType: LookupRow;
  powertrainType: LookupRow;
  motorPowerWatt: number | null;
  batteryCapacityWh: number | null;
  rangeKm: number | null;
  chargingTimeMinutes: number | null;
  hasLockingDifferential: boolean | null;
  imageUrl: string | null;
  descriptionKa: string | null;
  descriptionEn: string | null;
  descriptionRu: string | null;
  popularity: number;
  createdAt: Date;
  updatedAt: Date;
};

function toNamedRef(row: NamedRefRow) {
  return { id: row.id, name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu }, slug: row.slug };
}

export function toVehicleCatalogResponse(row: VehicleCatalogRow) {
  return {
    id: row.id,
    category: toNamedRef(row.model.category),
    brand: { id: row.brand.id, name: row.brand.name, slug: row.brand.slug },
    model: { id: row.model.id, name: row.model.name, slug: row.model.slug },
    submittedBy: row.submittedBy
      ? { id: row.submittedBy.id, name: `${row.submittedBy.firstName} ${row.submittedBy.lastName}` }
      : null,
    variant: row.variant,
    yearFrom: row.yearFrom,
    yearTo: row.yearTo,
    engineVolumeCc: row.engineVolumeCc,
    enginePowerHp: row.enginePowerHp,
    cylinderCount: row.cylinderCount,
    gearCount: row.gearCount,
    seatCount: row.seatCount,
    weightKg: row.weightKg,
    seatHeightMm: row.seatHeightMm,
    fuelTankLiters: row.fuelTankLiters != null ? Number(row.fuelTankLiters) : null,
    oilCapacityLiters: row.oilCapacityLiters != null ? Number(row.oilCapacityLiters) : null,
    topSpeedKmh: row.topSpeedKmh,
    hasAbs: row.hasAbs,
    fuelType: row.fuelType,
    transmissionType: row.transmissionType,
    coolingType: row.coolingType,
    finalDriveType: row.finalDriveType,
    driveType: row.driveType,
    startType: row.startType,
    powertrainType: row.powertrainType,
    motorPowerWatt: row.motorPowerWatt,
    batteryCapacityWh: row.batteryCapacityWh,
    rangeKm: row.rangeKm,
    chargingTimeMinutes: row.chargingTimeMinutes,
    hasLockingDifferential: row.hasLockingDifferential,
    imageUrl: row.imageUrl,
    descriptionKa: row.descriptionKa,
    descriptionEn: row.descriptionEn,
    descriptionRu: row.descriptionRu,
    popularity: row.popularity,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function assertOptionalLookupExists(
  id: number | null | undefined,
  type: LookupType,
  label: string,
) {
  if (id == null) return;
  const record = await lookupsRepository.findById(getLookupDelegate(type), id);
  if (!record) {
    throw new ApiError(400, `მითითებული ${label} არ არსებობს`);
  }
}

// Exported for reuse by vehicle-catalog-bulk-import.service.ts, which needs
// the exact same per-row FK validation as the single-row create endpoint.
export async function assertRefsExist(input: {
  brandId: number;
  modelId: number;
  fuelTypeId?: number | null;
  transmissionTypeId?: number | null;
  coolingTypeId?: number | null;
  finalDriveTypeId?: number | null;
  driveTypeId?: number | null;
  startTypeId?: number | null;
  powertrainTypeId?: number | null;
}) {
  const brand = await brandsRepository.findById(input.brandId);
  if (!brand) {
    throw new ApiError(400, "მითითებული მარკა არ არსებობს");
  }

  const model = await modelsRepository.findById(input.modelId);
  if (!model) {
    throw new ApiError(400, "მითითებული მოდელი არ არსებობს");
  }
  if (model.brandId !== input.brandId) {
    throw new ApiError(400, "მითითებული მოდელი არ ეკუთვნის ამორჩეულ მარკას");
  }

  await assertOptionalLookupExists(input.fuelTypeId, "fuel-types", "საწვავის ტიპი");
  await assertOptionalLookupExists(
    input.transmissionTypeId,
    "transmission-types",
    "გადაცემათა კოლოფის ტიპი",
  );
  await assertOptionalLookupExists(input.coolingTypeId, "cooling-types", "გაგრილების ტიპი");
  await assertOptionalLookupExists(
    input.finalDriveTypeId,
    "final-drive-types",
    "საბოლოო გადაცემის ტიპი",
  );
  await assertOptionalLookupExists(input.driveTypeId, "drive-types", "წამყვანი თვლების ტიპი");
  await assertOptionalLookupExists(input.startTypeId, "start-types", "გაშვების სისტემა");
  await assertOptionalLookupExists(
    input.powertrainTypeId,
    "powertrain-types",
    "ძრავის კვების ტიპი",
  );
}

const DEFAULT_PAGE_SIZE = 20;

// GET /vehicle-catalog — the admin catalog list screen. Always paginated
// (page 1 / DEFAULT_PAGE_SIZE when not given): full-list consumers (fitment
// pickers, garage, homepage search, ...) all read the lean listVehicleCatalogOptions
// instead.
export async function listVehicleCatalog(query: VehicleCatalogListQuery = {}) {
  const where = applyVehicleCatalogAdminFilters(query.adminFilters);
  const { page, pageSize, skip, take } = resolvePage(query, DEFAULT_PAGE_SIZE);
  const [rows, total] = await Promise.all([
    vehicleCatalogRepository.findMany(where, skip, take),
    vehicleCatalogRepository.count(where),
  ]);
  return { items: rows.map(toVehicleCatalogResponse), total, page, pageSize };
}

// Cached until a catalog/brand/model/category write — see
// vehicle-catalog-options-cache.ts.
// (cache.getOrLoad: one shared read on a miss, and a read that a write
// invalidated mid-flight isn't stored.)
export function listVehicleCatalogOptions() {
  return cache.getOrLoad(VEHICLE_CATALOG_OPTIONS_CACHE_KEY, async () =>
    (await vehicleCatalogRepository.findOptions()).map(toCatalogOption),
  );
}

// The admin picker's search over the cached option list (no extra DB
// work): every whitespace-separated word must appear in the entry's
// brand / model / variant / years / category text, case-insensitively —
// "yamaha mt 2019" finds "Yamaha MT-07 (2018–2020)" style entries by year
// too. `ids` instead returns exactly those entries.
export async function searchVehicleCatalogOptions(query: { q?: string; ids?: number[]; limit: number }) {
  const options = await listVehicleCatalogOptions();
  if (query.ids) {
    const wanted = new Set(query.ids);
    return options.filter((option) => wanted.has(option.id));
  }
  const words = (query.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return options.slice(0, query.limit);

  const matches: typeof options = [];
  for (const option of options) {
    const yearFrom = option.yearFrom ?? null;
    const yearTo = option.yearTo ?? yearFrom;
    const text = [
      option.brand.name,
      option.model.name,
      option.variant ?? "",
      yearFrom ?? "",
      yearTo ?? "",
      option.category.name.ka,
      option.category.name.en,
    ]
      .join(" ")
      .toLowerCase();
    const fits = words.every((word) => {
      if (text.includes(word)) return true;
      // A year inside the entry's range ("2019" for 2018–2020).
      const year = /^\d{4}$/.test(word) ? Number(word) : null;
      return year != null && yearFrom != null && yearTo != null && year >= yearFrom && year <= yearTo;
    });
    if (fits) {
      matches.push(option);
      if (matches.length >= query.limit) break;
    }
  }
  return matches;
}

function toCatalogOption(row: Awaited<ReturnType<typeof vehicleCatalogRepository.findOptions>>[number]) {
  return {
    id: row.id,
    category: toNamedRef(row.model.category),
    brand: row.brand,
    model: { id: row.model.id, name: row.model.name, slug: row.model.slug },
    variant: row.variant,
    yearFrom: row.yearFrom,
    yearTo: row.yearTo,
  };
}

// Sitemap feed for the "parts for <vehicle>" pages (/compatible-products/…):
// only vehicles at least one active product actually fits — an empty page
// is noindex anyway (see that page's generateMetadata), so listing it would
// just waste crawl budget. Computed for the whole catalog in memory from four
// queries (vehicleCatalogRepository.findCompatibilityInputs) — it used to run
// three queries per catalog entry, tens of seconds for a bulk-imported
// catalog — cached for an hour, and concurrent requests during a miss share
// one computation instead of each running it.
const COMPATIBLE_OPTIONS_CACHE_KEY = "vehicleCatalog:optionsWithCompatibleProducts";
const COMPATIBLE_OPTIONS_CACHE_TTL_MS = 60 * 60 * 1000;
type CatalogOption = Awaited<ReturnType<typeof listVehicleCatalogOptions>>[number];
let compatibleOptionsInFlight: Promise<CatalogOption[]> | null = null;

// Spec rule field -> the catalog column holding that spec's lookup id.
const SPEC_FIELD_COLUMN = {
  FUEL_TYPE: "fuelTypeId",
  TRANSMISSION_TYPE: "transmissionTypeId",
  COOLING_TYPE: "coolingTypeId",
  FINAL_DRIVE_TYPE: "finalDriveTypeId",
  DRIVE_TYPE: "driveTypeId",
  START_TYPE: "startTypeId",
  POWERTRAIN_TYPE: "powertrainTypeId",
} as const;

async function computeOptionsWithCompatibleProducts(): Promise<CatalogOption[]> {
  const fitmentDisabledCategoryIds = await getVehicleFitmentDisabledCategoryIds();
  const [options, { fitments, rules, specs, categories }] = await Promise.all([
    listVehicleCatalogOptions(),
    vehicleCatalogRepository.findCompatibilityInputs([...fitmentDisabledCategoryIds]),
  ]);
  // An ALL rule on any listable product fits every vehicle.
  if (rules.some((rule) => rule.type === "ALL")) return options;

  const fittedIds = new Set(fitments.map((fitment) => fitment.vehicleCatalogId));
  const ruleCategoryIds = new Set(
    rules.filter((rule) => rule.type === "CATEGORY" && rule.categoryId != null).map((rule) => rule.categoryId!),
  );
  const ruleSpecs = new Set(
    rules
      .filter((rule) => rule.type === "SPEC" && rule.specField != null && rule.specLookupItemId != null)
      .map((rule) => `${rule.specField}:${rule.specLookupItemId}`),
  );
  const parentIdById = new Map(categories.map((category) => [category.id, category.parentId]));
  const categoryOrAncestorHasRule = (categoryId: number) => {
    for (let current: number | null = categoryId; current != null; current = parentIdById.get(current) ?? null) {
      if (ruleCategoryIds.has(current)) return true;
    }
    return false;
  };
  const specById = new Map(specs.map((spec) => [spec.id, spec]));

  return options.filter((option) => {
    if (fittedIds.has(option.id)) return true;
    const spec = specById.get(option.id);
    if (!spec) return false;
    if (ruleCategoryIds.size > 0 && categoryOrAncestorHasRule(spec.model.categoryId)) return true;
    if (ruleSpecs.size === 0) return false;
    return Object.entries(SPEC_FIELD_COLUMN).some(([field, column]) => {
      const value = spec[column];
      return value != null && ruleSpecs.has(`${field}:${value}`);
    });
  });
}

export async function listVehicleCatalogOptionsWithCompatibleProducts(): Promise<CatalogOption[]> {
  const cached = cache.get<CatalogOption[]>(COMPATIBLE_OPTIONS_CACHE_KEY);
  if (cached) return cached;
  if (!compatibleOptionsInFlight) {
    compatibleOptionsInFlight = computeOptionsWithCompatibleProducts()
      .then((result) => {
        cache.set(COMPATIBLE_OPTIONS_CACHE_KEY, result, COMPATIBLE_OPTIONS_CACHE_TTL_MS);
        return result;
      })
      .finally(() => {
        compatibleOptionsInFlight = null;
      });
  }
  return compatibleOptionsInFlight;
}

// A guest's cookie garage (frontend lib/guest-garage.ts) resolved to full
// entries — public, so no submittedBy. Unknown ids are simply absent.
export async function getVehicleCatalogEntriesByIds(ids: number[]) {
  const rows = await vehicleCatalogRepository.findManyByIds(ids);
  return rows.map((row) => ({ ...toVehicleCatalogResponse(row), submittedBy: null }));
}

export async function getVehicleCatalogEntry(id: number) {
  const row = await vehicleCatalogRepository.findById(id);
  if (!row) {
    throw new ApiError(404, "ტექნიკის ჩანაწერი ვერ მოიძებნა");
  }
  return toVehicleCatalogResponse(row);
}

// Exported for vehicle-catalog-bulk-import.service.ts's per-row create, so
// a race there gets the same clean message as the single-row paths below
// instead of falling through to a generic "უცნობი შეცდომა".
export const DUPLICATE_VEHICLE_CATALOG_MESSAGE =
  "ამ მოდელის, ვარიანტისა და წლების კომბინაციით ჩანაწერი უკვე არსებობს";

// Exported for reuse by vehicle-catalog-bulk-import.service.ts — see
// assertRefsExist above for the same reasoning.
export async function assertNoDuplicate(params: {
  modelId: number;
  variant: string;
  yearFrom: number | null;
  yearTo: number | null;
  excludeId?: number;
}) {
  const duplicate = await vehicleCatalogRepository.findDuplicate(params);
  if (duplicate) {
    throw new ApiError(409, DUPLICATE_VEHICLE_CATALOG_MESSAGE);
  }
}

export async function createVehicleCatalogEntry(input: CreateVehicleCatalogInput) {
  await assertRefsExist(input);

  const variant = input.variant ?? "";
  await assertNoDuplicate({
    modelId: input.modelId,
    variant,
    yearFrom: input.yearFrom ?? null,
    yearTo: input.yearTo ?? null,
  });

  // Closes the gap between assertNoDuplicate's pre-check and this create —
  // two near-simultaneous submissions of the same model+variant+years (now
  // catchable at the DB even when yearFrom/yearTo are null, see the
  // NULLS NOT DISTINCT migration on this table) would otherwise surface as
  // a raw 500 to whichever request loses the race.
  const row = await runUniqueCheckedWrite(
    () => vehicleCatalogRepository.create({ ...input, variant }),
    "yearFrom",
    DUPLICATE_VEHICLE_CATALOG_MESSAGE,
  );
  invalidateVehicleCatalogOptions();
  return toVehicleCatalogResponse(row);
}

function formatYearRange(yearFrom: number | null, yearTo: number | null) {
  if (yearFrom != null && yearTo != null) return `${yearFrom}–${yearTo}`;
  if (yearFrom != null) return `${yearFrom}+`;
  return `≤${yearTo}`;
}

// Self-service: a logged-in customer's garage flow couldn't find their
// vehicle in the catalog, so they submit a reduced spec sheet themselves —
// existing brand/model only (no new-brand/new-model creation), the model
// generation's release years (yearFrom/yearTo, same meaning as the admin
// form), and a handful of the most commonly-known specs. `year` is the
// specific year of the caller's own vehicle — distinct from the catalog
// row's range — validated against it and stored on their GarageVehicle row.
// Immediately adds it to their own garage too, in the same transaction,
// since that's the entire reason they're here.
export async function submitVehicleCatalogEntry(userId: number, input: SubmitVehicleCatalogInput) {
  await assertRefsExist({
    brandId: input.brandId,
    modelId: input.modelId,
    fuelTypeId: input.fuelTypeId,
    transmissionTypeId: input.transmissionTypeId,
  });

  const yearFrom = input.yearFrom ?? null;
  const yearTo = input.yearTo ?? null;
  const outOfRange =
    (yearFrom != null && input.year < yearFrom) || (yearTo != null && input.year > yearTo);
  if (outOfRange) {
    throw new ApiError(
      400,
      `წელი (${input.year}) არ ჯდება მითითებულ გამოშვების დიაპაზონში (${formatYearRange(yearFrom, yearTo)})`,
    );
  }

  const variant = input.variant ?? "";
  await assertNoDuplicate({
    modelId: input.modelId,
    variant,
    yearFrom,
    yearTo,
  });

  // This is the reachable-by-any-logged-in-customer path (not admin-only
  // like createVehicleCatalogEntry above), so the race is far more likely
  // to actually happen in practice — two owners of the identical bike using
  // "couldn't find mine" around the same moment. Same runUniqueCheckedWrite
  // rationale as create above.
  const { catalog, garageVehicle } = await runUniqueCheckedWrite(
    () =>
      vehicleCatalogRepository.createSubmission(
        {
          brandId: input.brandId,
          modelId: input.modelId,
          variant,
          yearFrom,
          yearTo,
          engineVolumeCc: input.engineVolumeCc ?? null,
          enginePowerHp: input.enginePowerHp ?? null,
          fuelTypeId: input.fuelTypeId ?? null,
          transmissionTypeId: input.transmissionTypeId ?? null,
          userId,
        },
        userId,
        input.year,
        input.vin,
      ),
    "yearFrom",
    DUPLICATE_VEHICLE_CATALOG_MESSAGE,
  );
  invalidateVehicleCatalogOptions();
  // Same as a regular garage add: a first vehicle becomes the primary one.
  await garageRepository.ensurePrimary(userId);
  const isPrimary =
    (await prisma.garageVehicle.findUnique({ where: { id: garageVehicle.id }, select: { isPrimary: true } }))
      ?.isPrimary ?? false;

  return {
    id: garageVehicle.id,
    year: garageVehicle.year,
    vin: garageVehicle.vin,
    imageUrl: null,
    isPrimary,
    lastServiceAt: null,
    vehicleCatalog: toVehicleCatalogResponse(catalog),
    createdAt: garageVehicle.createdAt,
    updatedAt: garageVehicle.updatedAt,
  };
}

export async function updateVehicleCatalogEntry(id: number, input: UpdateVehicleCatalogInput) {
  const existing = await vehicleCatalogRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "ტექნიკის ჩანაწერი ვერ მოიძებნა");
  }

  await assertRefsExist({
    brandId: input.brandId ?? existing.brand.id,
    modelId: input.modelId ?? existing.model.id,
    fuelTypeId: input.fuelTypeId !== undefined ? input.fuelTypeId : existing.fuelType?.id,
    transmissionTypeId:
      input.transmissionTypeId !== undefined
        ? input.transmissionTypeId
        : existing.transmissionType?.id,
    coolingTypeId:
      input.coolingTypeId !== undefined ? input.coolingTypeId : existing.coolingType?.id,
    finalDriveTypeId:
      input.finalDriveTypeId !== undefined
        ? input.finalDriveTypeId
        : existing.finalDriveType?.id,
    driveTypeId: input.driveTypeId !== undefined ? input.driveTypeId : existing.driveType?.id,
    startTypeId: input.startTypeId !== undefined ? input.startTypeId : existing.startType?.id,
    powertrainTypeId:
      input.powertrainTypeId !== undefined
        ? input.powertrainTypeId
        : existing.powertrainType?.id,
  });

  await assertNoDuplicate({
    modelId: input.modelId ?? existing.model.id,
    variant: input.variant ?? existing.variant,
    yearFrom: input.yearFrom !== undefined ? input.yearFrom : existing.yearFrom,
    yearTo: input.yearTo !== undefined ? input.yearTo : existing.yearTo,
    excludeId: id,
  });

  const row = await runUniqueCheckedWrite(
    () => vehicleCatalogRepository.update(id, input),
    "yearFrom",
    DUPLICATE_VEHICLE_CATALOG_MESSAGE,
  );
  invalidateVehicleCatalogOptions();
  return toVehicleCatalogResponse(row);
}

export async function setVehicleCatalogImage(id: number, file: Express.Multer.File) {
  const existing = await vehicleCatalogRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "ტექნიკის ჩანაწერი ვერ მოიძებნა");
  }

  const imageUrl = await saveUploadedImage("vehicle-catalog", file);
  const row = await vehicleCatalogRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toVehicleCatalogResponse(row);
}

export async function deleteVehicleCatalogEntry(id: number) {
  const existing = await vehicleCatalogRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "ტექნიკის ჩანაწერი ვერ მოიძებნა");
  }

  try {
    await vehicleCatalogRepository.delete(id);
    invalidateVehicleCatalogOptions();
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ApiError(
        400,
        "ეს ჩანაწერი გამოიყენება სხვა ჩანაწერებში (მაგ. გასაყიდი ტექნიკა), ჯერ წაშალეთ დამოკიდებული ჩანაწერები",
      );
    }
    throw error;
  }
  void deleteUploadedImage(existing.imageUrl);
}

// Contract check: the picker mapper must return exactly what
// vehicleCatalogOptionResponseSchema documents (the frontend's
// VehicleCatalogOption type is generated from it — see
// lib/response-contract.ts).
type _VehicleCatalogOptionContract = Expect<ResponseMatches<
  Awaited<ReturnType<typeof listVehicleCatalogOptions>>[number],
  z.infer<typeof vehicleCatalogOptionResponseSchema>
>>;

// The same option list in a compact shape for the storefront's vehicle
// pickers: each category / brand / model written once, entries as id
// tuples — instead of repeating category (three languages), brand and model
// objects on every one of ~3,500 rows. Built from the cached list (an
// in-memory reshape, no DB work). Expanded back on the client by
// frontend lib/api/vehicle-catalog.ts's expandVehicleCatalogOptions.
export async function listVehicleCatalogOptionsCompact() {
  const options = await listVehicleCatalogOptions();
  const categories = new Map<number, (typeof options)[number]["category"]>();
  const brands = new Map<number, (typeof options)[number]["brand"]>();
  const models = new Map<number, { id: number; name: string; slug: string; brandId: number; categoryId: number }>();
  const entries: [number, number, string, number | null, number | null][] = [];
  for (const option of options) {
    categories.set(option.category.id, option.category);
    brands.set(option.brand.id, option.brand);
    models.set(option.model.id, { ...option.model, brandId: option.brand.id, categoryId: option.category.id });
    // [catalog id, model id, variant, yearFrom, yearTo]
    entries.push([option.id, option.model.id, option.variant, option.yearFrom, option.yearTo]);
  }
  return {
    categories: [...categories.values()],
    brands: [...brands.values()],
    models: [...models.values()],
    entries,
  };
}
