import { ApiError } from "../../lib/ApiError.js";
import { isReorderPermutation } from "../../lib/reorder.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { specialOrderItemsRepository } from "./special-order-items.repository.js";
import type {
  CreateSpecialOrderItemInput,
  ReorderSpecialOrderItemsInput,
  UpdateSpecialOrderItemInput,
} from "./special-order-items.schema.js";

const NOT_FOUND = "პოზიცია ვერ მოიძებნა";

type SpecialOrderItemRow = NonNullable<Awaited<ReturnType<typeof specialOrderItemsRepository.findById>>>;

function toResponse(row: SpecialOrderItemRow) {
  return {
    id: row.id,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    description:
      row.descriptionKa != null && row.descriptionEn != null && row.descriptionRu != null
        ? { ka: row.descriptionKa, en: row.descriptionEn, ru: row.descriptionRu }
        : null,
    imageUrl: row.imageUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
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

async function findOrThrow(id: number) {
  const row = await specialOrderItemsRepository.findById(id);
  if (!row) throw new ApiError(404, NOT_FOUND);
  return row;
}

// onlyActive: the public /special-order page; the admin list shows everything.
export async function listSpecialOrderItems(onlyActive?: boolean) {
  return (await specialOrderItemsRepository.findMany(onlyActive)).map(toResponse);
}

export async function createSpecialOrderItem(input: CreateSpecialOrderItemInput) {
  const row = await specialOrderItemsRepository.create({
    nameKa: input.name.ka,
    nameEn: input.name.en,
    nameRu: input.name.ru,
    ...descriptionColumns(input.description ?? null),
    isActive: input.isActive ?? true,
  });
  return toResponse(row);
}

export async function updateSpecialOrderItem(id: number, input: UpdateSpecialOrderItemInput) {
  await findOrThrow(id);
  const row = await specialOrderItemsRepository.update(id, {
    ...(input.name !== undefined ? { nameKa: input.name.ka, nameEn: input.name.en, nameRu: input.name.ru } : {}),
    ...(input.description !== undefined ? descriptionColumns(input.description) : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });
  return toResponse(row);
}

export async function setSpecialOrderItemImage(id: number, file: Express.Multer.File) {
  const existing = await findOrThrow(id);
  const imageUrl = await saveUploadedImage("special-order-items", file);
  const row = await specialOrderItemsRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function removeSpecialOrderItemImage(id: number) {
  const existing = await findOrThrow(id);
  const row = await specialOrderItemsRepository.updateImage(id, null);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function reorderSpecialOrderItems(input: ReorderSpecialOrderItemsInput) {
  const existingIds = new Set((await specialOrderItemsRepository.findMany()).map((row) => row.id));
  if (!isReorderPermutation(input.ids, existingIds)) {
    throw new ApiError(400, "მითითებული პოზიციების სია არ ემთხვევა არსებულს");
  }
  await specialOrderItemsRepository.reorder(input.ids);
  return listSpecialOrderItems();
}

export async function deleteSpecialOrderItem(id: number) {
  const existing = await findOrThrow(id);
  await specialOrderItemsRepository.delete(id);
  void deleteUploadedImage(existing.imageUrl);
}
