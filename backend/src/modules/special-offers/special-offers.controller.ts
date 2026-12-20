import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import * as specialOffersService from "./special-offers.service.js";
import type {
  CreateSpecialOfferInput,
  ReorderSpecialOffersInput,
  UpdateSpecialOfferInput,
} from "./special-offers.schema.js";

export async function list(_req: Request, res: Response) {
  res.status(200).json({ items: await specialOffersService.listSpecialOffers() });
}

export async function listPublic(req: Request, res: Response) {
  const limit = Number(req.query.limit);
  const items = await specialOffersService.listLiveSpecialOffers(
    Number.isInteger(limit) && limit > 0 && limit <= 50 ? limit : undefined,
  );
  res.status(200).json({ items });
}

export async function recordClick(req: Request<{ id: string }>, res: Response) {
  await specialOffersService.recordSpecialOfferClick(Number(req.params.id));
  res.status(204).send();
}

export async function create(req: Request<unknown, unknown, CreateSpecialOfferInput>, res: Response) {
  res.status(201).json({ item: await specialOffersService.createSpecialOffer(req.body) });
}

export async function update(req: Request<{ id: string }, unknown, UpdateSpecialOfferInput>, res: Response) {
  res.status(200).json({ item: await specialOffersService.updateSpecialOffer(Number(req.params.id), req.body) });
}

function uploadHandler(kind: "card" | "wide") {
  return async (req: Request<{ id: string }>, res: Response) => {
    if (!req.file) throw new ApiError(400, "სურათი არ არის ატვირთული");
    const item = await specialOffersService.setSpecialOfferImage(Number(req.params.id), kind, req.file);
    res.status(200).json({ item });
  };
}
export const uploadImage = uploadHandler("card");
export const uploadWideImage = uploadHandler("wide");

export async function reorder(req: Request<unknown, unknown, ReorderSpecialOffersInput>, res: Response) {
  res.status(200).json({ items: await specialOffersService.reorderSpecialOffers(req.body) });
}

export async function remove(req: Request<{ id: string }>, res: Response) {
  await specialOffersService.deleteSpecialOffer(Number(req.params.id));
  res.status(204).send();
}
