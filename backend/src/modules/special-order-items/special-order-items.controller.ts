import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import * as specialOrderItemsService from "./special-order-items.service.js";
import type {
  CreateSpecialOrderItemInput,
  ReorderSpecialOrderItemsInput,
  UpdateSpecialOrderItemInput,
} from "./special-order-items.schema.js";

export async function list(_req: Request, res: Response) {
  res.status(200).json({ items: await specialOrderItemsService.listSpecialOrderItems() });
}

export async function listPublic(_req: Request, res: Response) {
  res.status(200).json({ items: await specialOrderItemsService.listSpecialOrderItems(true) });
}

export async function create(req: Request<unknown, unknown, CreateSpecialOrderItemInput>, res: Response) {
  res.status(201).json({ item: await specialOrderItemsService.createSpecialOrderItem(req.body) });
}

export async function update(req: Request<{ id: string }, unknown, UpdateSpecialOrderItemInput>, res: Response) {
  res.status(200).json({ item: await specialOrderItemsService.updateSpecialOrderItem(Number(req.params.id), req.body) });
}

export async function uploadImage(req: Request<{ id: string }>, res: Response) {
  if (!req.file) throw new ApiError(400, "სურათი არ არის ატვირთული");
  res.status(200).json({ item: await specialOrderItemsService.setSpecialOrderItemImage(Number(req.params.id), req.file) });
}

export async function removeImage(req: Request<{ id: string }>, res: Response) {
  res.status(200).json({ item: await specialOrderItemsService.removeSpecialOrderItemImage(Number(req.params.id)) });
}

export async function reorder(req: Request<unknown, unknown, ReorderSpecialOrderItemsInput>, res: Response) {
  res.status(200).json({ items: await specialOrderItemsService.reorderSpecialOrderItems(req.body) });
}

export async function remove(req: Request, res: Response) {
  await specialOrderItemsService.deleteSpecialOrderItem(Number(req.params.id));
  res.status(204).send();
}
