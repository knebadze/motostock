import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import * as collectionsService from "./collections.service.js";
import type { CollectionRulesInput, CreateCollectionInput, UpdateCollectionInput } from "./collections.schema.js";

export async function list(_req: Request, res: Response) {
  const items = await collectionsService.listCollections();
  res.status(200).json({ items });
}

export async function get(req: Request<{ id: string }>, res: Response) {
  const item = await collectionsService.getCollection(Number(req.params.id));
  res.status(200).json({ item });
}

export async function getPublic(req: Request<{ slug: string }>, res: Response) {
  const result = await collectionsService.getPublicCollection(req.params.slug);
  res.status(200).json(result);
}

export async function sitemap(_req: Request, res: Response) {
  const items = await collectionsService.listLiveCollectionSitemapEntries();
  res.status(200).json({ items });
}

export async function previewCount(req: Request<unknown, unknown, CollectionRulesInput>, res: Response) {
  const result = await collectionsService.previewCollectionProductCount(req.body);
  res.status(200).json(result);
}

export async function create(req: Request<unknown, unknown, CreateCollectionInput>, res: Response) {
  const item = await collectionsService.createCollection(req.body);
  res.status(201).json({ item });
}

export async function update(req: Request<{ id: string }, unknown, UpdateCollectionInput>, res: Response) {
  const item = await collectionsService.updateCollection(Number(req.params.id), req.body);
  res.status(200).json({ item });
}

function uploadHandler(kind: "desktop" | "mobile") {
  return async (req: Request<{ id: string }>, res: Response) => {
    if (!req.file) throw new ApiError(400, "სურათი არ არის ატვირთული");
    const item = await collectionsService.setCollectionImage(Number(req.params.id), kind, req.file);
    res.status(200).json({ item });
  };
}
export const uploadImage = uploadHandler("desktop");
export const uploadMobileImage = uploadHandler("mobile");

export async function removeMobileImage(req: Request<{ id: string }>, res: Response) {
  const item = await collectionsService.removeCollectionMobileImage(Number(req.params.id));
  res.status(200).json({ item });
}

export async function remove(req: Request<{ id: string }>, res: Response) {
  await collectionsService.deleteCollection(Number(req.params.id));
  res.status(204).send();
}

export async function headerLink(_req: Request, res: Response) {
  res.status(200).json({ item: await collectionsService.getHeaderLink() });
}

export async function cards(req: Request, res: Response) {
  const { ids } = req.query as unknown as { ids: number[] };
  res.status(200).json({ items: await collectionsService.listCollectionCards(ids) });
}
