import { ApiError } from "../../lib/ApiError.js";
import { isForeignKeyViolation } from "../../lib/prismaErrors.js";
import { isReorderPermutation } from "../../lib/reorder.js";
import { serviceTypesRepository } from "./service-types.repository.js";
import type {
  CreateServiceTypeInput,
  ReorderServiceTypesInput,
  UpdateServiceTypeInput,
} from "./service-types.schema.js";

type ServiceTypeRow = {
  id: number;
  nameKa: string;
  nameEn: string;
  nameRu: string;
  hasPositionOption: boolean;
  hasFilterOption: boolean;
  defaultPrice: { toString(): string } | null;
  descriptionKa: string | null;
  descriptionEn: string | null;
  descriptionRu: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

function toDescription(row: Pick<ServiceTypeRow, "descriptionKa" | "descriptionEn" | "descriptionRu">) {
  return row.descriptionKa != null && row.descriptionEn != null && row.descriptionRu != null
    ? { ka: row.descriptionKa, en: row.descriptionEn, ru: row.descriptionRu }
    : null;
}

// All three languages empty → no description (null columns).
function descriptionColumns(description: { ka: string; en: string; ru: string } | null) {
  const blank = !description || (!description.ka && !description.en && !description.ru);
  return {
    descriptionKa: blank ? null : description.ka,
    descriptionEn: blank ? null : description.en,
    descriptionRu: blank ? null : description.ru,
  };
}

function toResponse(row: ServiceTypeRow) {
  return {
    id: row.id,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    hasPositionOption: row.hasPositionOption,
    hasFilterOption: row.hasFilterOption,
    defaultPrice: row.defaultPrice != null ? Number(row.defaultPrice) : null,
    description: toDescription(row),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listServiceTypes(onlyActive?: boolean) {
  const rows = await serviceTypesRepository.findMany(onlyActive);
  return rows.map(toResponse);
}

// Public /service page — active types in the admin's order, names only
// (see publicServiceTypeResponseSchema).
export async function listPublicServiceTypes() {
  const rows = await serviceTypesRepository.findMany(true);
  return rows.map((row) => ({
    id: row.id,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    description: toDescription(row),
  }));
}

export async function getServiceType(id: number) {
  const row = await serviceTypesRepository.findById(id);
  if (!row) {
    throw new ApiError(404, "სერვისის ტიპი ვერ მოიძებნა");
  }
  return toResponse(row);
}

export async function createServiceType(input: CreateServiceTypeInput) {
  const row = await serviceTypesRepository.create({
    nameKa: input.name.ka,
    nameEn: input.name.en,
    nameRu: input.name.ru,
    hasPositionOption: input.hasPositionOption ?? false,
    hasFilterOption: input.hasFilterOption ?? false,
    defaultPrice: input.defaultPrice ?? null,
    ...descriptionColumns(input.description ?? null),
    isActive: input.isActive ?? true,
  });
  return toResponse(row);
}

export async function updateServiceType(id: number, input: UpdateServiceTypeInput) {
  const existing = await serviceTypesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სერვისის ტიპი ვერ მოიძებნა");
  }

  const row = await serviceTypesRepository.update(id, {
    ...(input.name !== undefined
      ? { nameKa: input.name.ka, nameEn: input.name.en, nameRu: input.name.ru }
      : {}),
    ...(input.hasPositionOption !== undefined ? { hasPositionOption: input.hasPositionOption } : {}),
    ...(input.hasFilterOption !== undefined ? { hasFilterOption: input.hasFilterOption } : {}),
    ...(input.defaultPrice !== undefined ? { defaultPrice: input.defaultPrice } : {}),
    ...(input.description !== undefined ? descriptionColumns(input.description) : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });
  return toResponse(row);
}

export async function reorderServiceTypes(input: ReorderServiceTypesInput) {
  const existing = await serviceTypesRepository.findMany();
  const existingIds = new Set(existing.map((row) => row.id));

  if (!isReorderPermutation(input.ids, existingIds)) {
    throw new ApiError(400, "მითითებული სერვისების სია არ ემთხვევა არსებულს");
  }

  await serviceTypesRepository.reorder(input.ids);
  return listServiceTypes();
}

export async function deleteServiceType(id: number) {
  const existing = await serviceTypesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "სერვისის ტიპი ვერ მოიძებნა");
  }

  try {
    await serviceTypesRepository.delete(id);
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ApiError(
        400,
        "ამ სერვისის ტიპით უკვე დაფიქსირებულია ისტორია — წაშლის ნაცვლად გამორთეთ (isActive)",
      );
    }
    throw error;
  }
}
