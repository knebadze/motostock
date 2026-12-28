import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import * as galleryImagesService from "./gallery-images.service.js";
import type { GalleryPage } from "./gallery-pages.js";
import type { ReorderGalleryImagesInput, UpdateGalleryImageInput } from "./gallery-images.schema.js";

export async function list(_req: Request, res: Response) {
  const items = await galleryImagesService.listGalleryImages();
  res.status(200).json({ items });
}

export async function listPublic(req: Request, res: Response) {
  const items = await galleryImagesService.listPublicGallery(req.query.page as GalleryPage);
  res.status(200).json({ items });
}

export async function upload(req: Request, res: Response) {
  const files = Array.isArray(req.files) ? req.files : [];
  const items = await galleryImagesService.uploadGalleryImages(req.query.page as GalleryPage, files);
  res.status(201).json({ items });
}

export async function update(req: Request<{ id: string }, unknown, UpdateGalleryImageInput>, res: Response) {
  const item = await galleryImagesService.updateGalleryImage(Number(req.params.id), req.body);
  res.status(200).json({ item });
}

export async function replaceImage(req: Request<{ id: string }>, res: Response) {
  if (!req.file) {
    throw new ApiError(400, "სურათი არ არის ატვირთული");
  }
  const item = await galleryImagesService.replaceGalleryImage(Number(req.params.id), req.file);
  res.status(200).json({ item });
}

export async function reorder(req: Request<unknown, unknown, ReorderGalleryImagesInput>, res: Response) {
  const items = await galleryImagesService.reorderGalleryImages(req.body);
  res.status(200).json({ items });
}

export async function remove(req: Request, res: Response) {
  await galleryImagesService.deleteGalleryImage(Number(req.params.id));
  res.status(204).send();
}
