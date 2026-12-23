import type { Request, Response } from "express";
import * as finaSyncService from "./fina-sync.service.js";
import { confirmOrderAfterFinaCheck } from "../orders/orders-admin.service.js";

export async function run(req: Request, res: Response) {
  const result = await finaSyncService.runSync("MANUAL", req.user!.sub);
  res.status(200).json({ run: result });
}

export async function list(_req: Request, res: Response) {
  const runs = await finaSyncService.listSyncRuns();
  res.status(200).json({ runs });
}

export async function syncOrder(req: Request, res: Response) {
  const orderId = Number(req.params.orderId);
  const result = await finaSyncService.syncOrderStock(orderId);

  // Every one of this order's FINA-linked items was found and refreshed AND
  // FINA actually holds enough of each to cover the web orders it hasn't
  // recorded yet (this one included) — only then is a still-PENDING order
  // auto-confirmed (see orders-admin.service.ts's confirmOrderAfterFinaCheck).
  // Merely reaching FINA used to be enough, so an order FINA couldn't cover
  // (the last unit sold at the register meanwhile) was confirmed anyway —
  // the stored stock is clamped to 0, which hid the oversell.
  const covered = result.items.every((item) => item.shortfall === 0);
  const order =
    result.checked > 0 && result.updated === result.checked && covered
      ? await confirmOrderAfterFinaCheck(orderId)
      : null;

  res.status(200).json({ ...result, order });
}

export async function syncProduct(req: Request, res: Response) {
  const productId = Number(req.params.productId);
  const result = await finaSyncService.syncProductStock(productId);
  res.status(200).json(result);
}
