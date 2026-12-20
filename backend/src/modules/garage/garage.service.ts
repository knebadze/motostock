import { ApiError } from "../../lib/ApiError.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { vehicleCatalogRepository } from "../vehicle-catalog/vehicle-catalog.repository.js";
import { toVehicleCatalogResponse } from "../vehicle-catalog/vehicle-catalog.service.js";
import { usersRepository } from "../users/users.repository.js";
import { garageRepository } from "./garage.repository.js";
import type {
  CreateGarageVehicleInput,
  ImportGarageVehiclesInput,
  UpdateGarageVehicleInput,
} from "./garage.schema.js";

function formatYearRange(yearFrom: number | null, yearTo: number | null) {
  if (yearFrom != null && yearTo != null) return `${yearFrom}–${yearTo}`;
  if (yearFrom != null) return `${yearFrom}+`;
  return `≤${yearTo}`;
}

async function assertCatalogEntryFitsYear(vehicleCatalogId: number, year: number) {
  const catalogEntry = await vehicleCatalogRepository.findById(vehicleCatalogId);
  if (!catalogEntry) {
    throw new ApiError(
      400,
      "მითითებული ტექნიკის კატალოგის ჩანაწერი არ არსებობს",
      "VEHICLE_CATALOG_ENTRY_NOT_FOUND",
    );
  }

  const outOfRange =
    (catalogEntry.yearFrom != null && year < catalogEntry.yearFrom) ||
    (catalogEntry.yearTo != null && year > catalogEntry.yearTo);
  if (outOfRange) {
    const range = formatYearRange(catalogEntry.yearFrom, catalogEntry.yearTo);
    throw new ApiError(
      400,
      `წელი (${year}) არ ჯდება კატალოგის ჩანაწერის დასაშვებ დიაპაზონში (${range})`,
      "VEHICLE_YEAR_OUT_OF_RANGE",
      { year, range },
    );
  }
}

// Staff view (admin user detail) — also says who submitted the catalog entry.
export function toStaffResponse(row: Parameters<typeof toResponse>[0]) {
  return { ...toResponse(row), vehicleCatalog: toVehicleCatalogResponse(row.vehicleCatalog) };
}

// Customer view: the catalog entry may have been submitted by another
// customer, whose name is not theirs to see.
export function toResponse(row: {
  id: number;
  year: number;
  vin: string | null;
  imageUrl: string | null;
  isPrimary: boolean;
  serviceRecords?: { performedAt: Date }[];
  vehicleCatalog: Parameters<typeof toVehicleCatalogResponse>[0];
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    year: row.year,
    vin: row.vin,
    imageUrl: row.imageUrl,
    isPrimary: row.isPrimary,
    lastServiceAt: row.serviceRecords?.[0]?.performedAt ?? null,
    vehicleCatalog: { ...toVehicleCatalogResponse(row.vehicleCatalog), submittedBy: null },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listMyGarage(userId: number) {
  const rows = await garageRepository.findByUserId(userId);
  return rows.map(toResponse);
}

export async function createGarageVehicle(userId: number, input: CreateGarageVehicleInput) {
  const row = await createGarageVehicleRow(userId, input);
  // The first vehicle in a garage becomes its primary one.
  await garageRepository.ensurePrimary(userId);
  return toResponse((await garageRepository.findById(row.id)) ?? row);
}

async function createGarageVehicleRow(userId: number, input: CreateGarageVehicleInput) {
  // Guards the users.service.ts mergeUserInto data black hole: without this,
  // a vehicle could still be added to a walk-in row that's already been
  // merged away (mergedIntoUserId set) — silently invisible, since the admin
  // workshop screen and the customer's own account both work off the MERGE
  // TARGET's garage from that point on, never this row's again.
  const user = await usersRepository.findById(userId);
  if (!user || user.mergedIntoUserId != null) {
    throw new ApiError(
      400,
      "მომხმარებელი შერწყმულია სხვა ანგარიშთან — გამოიყენეთ სამიზნე ანგარიშის გვერდი",
      "USER_ALREADY_MERGED",
    );
  }

  await assertCatalogEntryFitsYear(input.vehicleCatalogId, input.year);

  const row = await garageRepository.createWithPopularityBump({
    userId,
    vehicleCatalogId: input.vehicleCatalogId,
    year: input.year,
    vin: input.vin ?? null,
  });
  return row;
}

// Hands a guest's cookie garage over to their account right after sign-in.
// Skips what they already have (same catalog entry + year) and anything
// no longer valid (an entry deleted, a year out of range) instead of
// failing the whole batch — the cookie is cleared afterwards either way.
export async function importGarageVehicles(userId: number, input: ImportGarageVehiclesInput) {
  const existing = await garageRepository.findByUserId(userId);
  const owned = new Set(existing.map((row) => `${row.vehicleCatalogId}:${row.year}`));
  let imported = 0;
  for (const vehicle of input.vehicles) {
    const key = `${vehicle.vehicleCatalogId}:${vehicle.year}`;
    if (owned.has(key)) continue;
    try {
      await createGarageVehicleRow(userId, { vehicleCatalogId: vehicle.vehicleCatalogId, year: vehicle.year });
      owned.add(key);
      imported += 1;
    } catch (error) {
      if (!(error instanceof ApiError) || error.statusCode !== 400) throw error;
    }
  }
  await garageRepository.ensurePrimary(userId);
  return { imported, items: await listMyGarage(userId) };
}

export async function setPrimaryGarageVehicle(userId: number, id: number) {
  const existing = await garageRepository.findById(id);
  if (!existing || existing.userId !== userId) {
    throw new ApiError(404, "გარაჟის ჩანაწერი ვერ მოიძებნა", "GARAGE_VEHICLE_NOT_FOUND");
  }
  await garageRepository.setPrimary(userId, id);
  return listMyGarage(userId);
}

export async function updateGarageVehicle(
  userId: number,
  id: number,
  input: UpdateGarageVehicleInput,
) {
  const existing = await garageRepository.findById(id);
  if (!existing || existing.userId !== userId) {
    throw new ApiError(404, "გარაჟის ჩანაწერი ვერ მოიძებნა", "GARAGE_VEHICLE_NOT_FOUND");
  }

  await assertCatalogEntryFitsYear(input.vehicleCatalogId, input.year);

  const row = await garageRepository.updateWithPopularityBump(
    id,
    {
      vehicleCatalogId: input.vehicleCatalogId,
      year: input.year,
      vin: input.vin ?? null,
    },
    input.vehicleCatalogId !== existing.vehicleCatalogId ? existing.vehicleCatalogId : undefined,
  );
  return toResponse(row);
}

export async function setGarageVehicleImage(
  userId: number,
  id: number,
  file: Express.Multer.File,
) {
  const existing = await garageRepository.findById(id);
  if (!existing || existing.userId !== userId) {
    throw new ApiError(404, "გარაჟის ჩანაწერი ვერ მოიძებნა", "GARAGE_VEHICLE_NOT_FOUND");
  }

  const imageUrl = await saveUploadedImage("garage-vehicles", file);
  const row = await garageRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function deleteGarageVehicle(userId: number, id: number) {
  const existing = await garageRepository.findById(id);
  if (!existing || existing.userId !== userId) {
    throw new ApiError(404, "გარაჟის ჩანაწერი ვერ მოიძებნა", "GARAGE_VEHICLE_NOT_FOUND");
  }

  await garageRepository.deleteWithPopularityBump(id, existing.vehicleCatalogId);
  void deleteUploadedImage(existing.imageUrl);
  if (existing.isPrimary) await garageRepository.ensurePrimary(userId);
}
