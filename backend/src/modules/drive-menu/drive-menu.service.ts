import { ApiError } from "../../lib/ApiError.js";
import { isReorderPermutation } from "../../lib/reorder.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { driveMenuRepository } from "./drive-menu.repository.js";
import type {
  CreateDriveMenuItemInput,
  ReorderDriveMenuItemsInput,
  UpdateDriveMenuItemInput,
} from "./drive-menu.schema.js";

const NOT_FOUND = "მენიუს პოზიცია ვერ მოიძებნა";

type DriveMenuItemRow = NonNullable<Awaited<ReturnType<typeof driveMenuRepository.findById>>>;

function toResponse(row: DriveMenuItemRow) {
  return {
    id: row.id,
    name: { ka: row.nameKa, en: row.nameEn, ru: row.nameRu },
    price: Number(row.price),
    imageUrl: row.imageUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function findOrThrow(id: number) {
  const row = await driveMenuRepository.findById(id);
  if (!row) throw new ApiError(404, NOT_FOUND);
  return row;
}

// onlyActive: the public /drive page; the admin list shows everything.
export async function listDriveMenuItems(onlyActive?: boolean) {
  return (await driveMenuRepository.findMany(onlyActive)).map(toResponse);
}

export async function createDriveMenuItem(input: CreateDriveMenuItemInput) {
  const row = await driveMenuRepository.create({
    nameKa: input.name.ka,
    nameEn: input.name.en,
    nameRu: input.name.ru,
    price: input.price,
    isActive: input.isActive ?? true,
  });
  return toResponse(row);
}

export async function updateDriveMenuItem(id: number, input: UpdateDriveMenuItemInput) {
  await findOrThrow(id);
  const row = await driveMenuRepository.update(id, {
    ...(input.name !== undefined ? { nameKa: input.name.ka, nameEn: input.name.en, nameRu: input.name.ru } : {}),
    ...(input.price !== undefined ? { price: input.price } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });
  return toResponse(row);
}

export async function setDriveMenuItemImage(id: number, file: Express.Multer.File) {
  const existing = await findOrThrow(id);
  const imageUrl = await saveUploadedImage("drive-menu", file);
  const row = await driveMenuRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function removeDriveMenuItemImage(id: number) {
  const existing = await findOrThrow(id);
  const row = await driveMenuRepository.updateImage(id, null);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function reorderDriveMenuItems(input: ReorderDriveMenuItemsInput) {
  const existingIds = new Set((await driveMenuRepository.findMany()).map((row) => row.id));
  if (!isReorderPermutation(input.ids, existingIds)) {
    throw new ApiError(400, "მითითებული პოზიციების სია არ ემთხვევა არსებულს");
  }
  await driveMenuRepository.reorder(input.ids);
  return listDriveMenuItems();
}

export async function deleteDriveMenuItem(id: number) {
  const existing = await findOrThrow(id);
  await driveMenuRepository.delete(id);
  void deleteUploadedImage(existing.imageUrl);
}
