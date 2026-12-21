import type { Request, Response } from "express";
import { ApiError } from "../../lib/ApiError.js";
import * as driveMenuService from "./drive-menu.service.js";
import type {
  CreateDriveMenuItemInput,
  ReorderDriveMenuItemsInput,
  UpdateDriveMenuItemInput,
} from "./drive-menu.schema.js";

export async function list(_req: Request, res: Response) {
  res.status(200).json({ items: await driveMenuService.listDriveMenuItems() });
}

export async function listPublic(_req: Request, res: Response) {
  res.status(200).json({ items: await driveMenuService.listDriveMenuItems(true) });
}

export async function create(req: Request<unknown, unknown, CreateDriveMenuItemInput>, res: Response) {
  res.status(201).json({ item: await driveMenuService.createDriveMenuItem(req.body) });
}

export async function update(req: Request<{ id: string }, unknown, UpdateDriveMenuItemInput>, res: Response) {
  res.status(200).json({ item: await driveMenuService.updateDriveMenuItem(Number(req.params.id), req.body) });
}

export async function uploadImage(req: Request<{ id: string }>, res: Response) {
  if (!req.file) throw new ApiError(400, "სურათი არ არის ატვირთული");
  res.status(200).json({ item: await driveMenuService.setDriveMenuItemImage(Number(req.params.id), req.file) });
}

export async function removeImage(req: Request<{ id: string }>, res: Response) {
  res.status(200).json({ item: await driveMenuService.removeDriveMenuItemImage(Number(req.params.id)) });
}

export async function reorder(req: Request<unknown, unknown, ReorderDriveMenuItemsInput>, res: Response) {
  res.status(200).json({ items: await driveMenuService.reorderDriveMenuItems(req.body) });
}

export async function remove(req: Request, res: Response) {
  await driveMenuService.deleteDriveMenuItem(Number(req.params.id));
  res.status(204).send();
}
