import { ApiError } from "../../lib/ApiError.js";
import { isReorderPermutation } from "../../lib/reorder.js";
import { deleteUploadedImage, saveUploadedImage } from "../../lib/storage.js";
import { galleryImagesRepository } from "./gallery-images.repository.js";
import type { GalleryPage } from "./gallery-pages.js";
import type { ReorderGalleryImagesInput, UpdateGalleryImageInput } from "./gallery-images.schema.js";

const UPLOAD_SUBFOLDER = "gallery";
const NOT_FOUND_MESSAGE = "ფოტო ვერ მოიძებნა";

type GalleryImageRow = {
  id: number;
  page: string;
  imageUrl: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

function toResponse(row: GalleryImageRow) {
  return {
    id: row.id,
    // Only ever written through galleryPageSchema-validated input.
    page: row.page as GalleryPage,
    imageUrl: row.imageUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function findOrThrow(id: number) {
  const row = await galleryImagesRepository.findById(id);
  if (!row) throw new ApiError(404, NOT_FOUND_MESSAGE);
  return row;
}

export async function listGalleryImages() {
  const rows = await galleryImagesRepository.findMany();
  return rows.map(toResponse);
}

export async function listPublicGallery(page: GalleryPage) {
  const rows = await galleryImagesRepository.findActiveForPage(page);
  return rows.map(toResponse);
}

export async function uploadGalleryImages(page: GalleryPage, files: Express.Multer.File[]) {
  if (files.length === 0) throw new ApiError(400, "სურათი არ არის ატვირთული");

  const imageUrls: string[] = [];
  try {
    // One at a time: a rejected file (not a real image) stops the batch
    // and the already-saved ones are removed below, so nothing half-done
    // is left behind.
    for (const file of files) {
      imageUrls.push(await saveUploadedImage(UPLOAD_SUBFOLDER, file));
    }
    await galleryImagesRepository.createMany(page, imageUrls);
  } catch (error) {
    for (const url of imageUrls) void deleteUploadedImage(url);
    throw error;
  }
  return listGalleryImages();
}

export async function updateGalleryImage(id: number, input: UpdateGalleryImageInput) {
  const existing = await findOrThrow(id);
  const row =
    input.page !== undefined && input.page !== existing.page
      ? await galleryImagesRepository.moveToPage(id, input.page, input.isActive)
      : await galleryImagesRepository.update(id, {
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        });
  return toResponse(row);
}

export async function replaceGalleryImage(id: number, file: Express.Multer.File) {
  const existing = await findOrThrow(id);
  const imageUrl = await saveUploadedImage(UPLOAD_SUBFOLDER, file);
  const row = await galleryImagesRepository.updateImage(id, imageUrl);
  void deleteUploadedImage(existing.imageUrl);
  return toResponse(row);
}

export async function reorderGalleryImages(input: ReorderGalleryImagesInput) {
  const existing = await galleryImagesRepository.findIdsForPage(input.page);
  if (!isReorderPermutation(input.ids, new Set(existing.map((row) => row.id)))) {
    throw new ApiError(400, "მითითებული ფოტოების სია არ ემთხვევა ამ გვერდის გალერეას");
  }
  await galleryImagesRepository.reorder(input.ids);
  return listGalleryImages();
}

export async function deleteGalleryImage(id: number) {
  const existing = await findOrThrow(id);
  await galleryImagesRepository.delete(id);
  void deleteUploadedImage(existing.imageUrl);
}
