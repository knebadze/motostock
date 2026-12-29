"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ApiRequestError } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { updateOrderStatus, type AdminOrder } from "@/lib/api/orders";
import type { LookupItem } from "@/lib/api/lookups";

// Last-unit check (backend Order.needsStockVerification): an order taking an
// item's last unit(s) isn't auto-confirmed — staff find it on the shelf,
// then either confirm (the normal CONFIRMED move, which stamps the check) or
// cancel it as "not in stock", picking the missing lines: their stock isn't
// restored and the customer gets the out-of-stock email. Unchecked by the
// deadline, staff are alerted (email + WhatsApp) — the order is never
// cancelled automatically.
export function StockVerificationPanel({
  order,
  statuses,
  cancellationReasons,
  onUpdated,
}: {
  order: AdminOrder;
  statuses: LookupItem[];
  cancellationReasons: LookupItem[];
  onUpdated: (order: AdminOrder) => void;
}) {
  const lastUnitItemIds = order.items.filter((item) => item.lastUnitAtOrder).map((item) => item.id!);
  const [missingMode, setMissingMode] = useState(false);
  const [missingIds, setMissingIds] = useState<Set<number>>(() => new Set(lastUnitItemIds));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  // Read once on mount (render must stay pure) — the modal is short-lived.
  const [openedAt] = useState(() => Date.now());

  const confirmedStatus = statuses.find((status) => status.key === "CONFIRMED");
  const cancelledStatus = statuses.find((status) => status.key === "CANCELLED");
  const outOfStockReason = cancellationReasons.find((reason) => reason.key === "OUT_OF_STOCK");

  async function handleConfirm() {
    if (!confirmedStatus) {
      toast.error("„დადასტურებული“ სტატუსი ვერ მოიძებნა");
      return;
    }
    setSaving(true);
    try {
      onUpdated(await updateOrderStatus(order.id, confirmedStatus.id));
      toast.success("მარაგი დადასტურდა — შეკვეთა დადასტურებულია და მომხმარებელს ეცნობა");
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "დადასტურება ვერ მოხერხდა");
    } finally {
      setSaving(false);
    }
  }

  async function handleOutOfStock() {
    if (!cancelledStatus || !outOfStockReason) {
      toast.error("„გაუქმებული“ სტატუსი ან „მარაგი ამოიწურა“ მიზეზი ვერ მოიძებნა");
      return;
    }
    if (missingIds.size === 0) {
      toast.error("მონიშნეთ, რომელი ნივთი არ აღმოჩნდა");
      return;
    }
    setSaving(true);
    try {
      onUpdated(
        await updateOrderStatus(
          order.id,
          cancelledStatus.id,
          outOfStockReason.id,
          note.trim() || undefined,
          undefined,
          [...missingIds],
        ),
      );
      toast.success("შეკვეთა გაუქმდა — მომხმარებელს ეცნობა და ნივთის დაბრუნებისას შეტყობინებას მიიღებს");
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "გაუქმება ვერ მოხერხდა");
    } finally {
      setSaving(false);
    }
  }

  function toggleMissing(itemId: number, checked: boolean) {
    setMissingIds((current) => {
      const next = new Set(current);
      if (checked) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
      <div>
        <p className="text-sm font-semibold text-foreground">საჭიროებს მარაგის გადამოწმებას</p>
        <p className="mt-1 text-sm text-muted-foreground">
          შეკვეთაშია მარაგის ბოლო ცალი — გადაამოწმეთ თაროზე და დაადასტურეთ.
          {order.stockVerificationDeadline && (
            <>
              {" "}
              {new Date(order.stockVerificationDeadline).getTime() <= openedAt ? (
                <span className="font-semibold text-destructive">
                  ვადა გავიდა ({formatDateTime(order.stockVerificationDeadline)}) — ადმინს ეცნობა ელფოსტით და WhatsApp-ზე.
                </span>
              ) : (
                <>
                  თუ <span className="font-semibold text-foreground">{formatDateTime(order.stockVerificationDeadline)}</span>
                  -მდე არ დადასტურდა, ადმინს ეცნობება ელფოსტით და WhatsApp-ზე. შეკვეთა არ გაუქმდება.
                </>
              )}
            </>
          )}
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm text-foreground">
          {order.items
            .filter((item) => item.lastUnitAtOrder)
            .map((item) => (
              <li key={item.id}>
                {item.itemName.ka} — {item.quantity} ცალი
              </li>
            ))}
        </ul>
      </div>

      {missingMode ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3">
          <p className="text-sm font-medium">რომელი ნივთი არ აღმოჩნდა მარაგში?</p>
          <div className="flex flex-col gap-2">
            {order.items.map((item) => (
              <label key={item.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={missingIds.has(item.id!)}
                  onChange={(event) => toggleMissing(item.id!, event.target.checked)}
                  className="size-4 accent-primary"
                />
                {item.itemName.ka} — {item.quantity} ცალი
              </label>
            ))}
          </div>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="შენიშვნა (არასავალდებულო)"
            aria-label="შენიშვნა"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <p className="text-xs text-muted-foreground">
            შეკვეთა მთლიანად გაუქმდება. მონიშნული ნივთების მარაგი არ დაბრუნდება (ფიზიკურად არ არსებობს), დანარჩენის —
            დაბრუნდება. მომხმარებელი მიიღებს ბოდიშის წერილს და ავტომატურად გამოიწერს შეტყობინებას ნივთის მარაგში
            დაბრუნებაზე. FINA-ს ნივთი თუ ისევ მარაგში უწერია, საიტზე მაინც 0 დარჩება — სანამ ბუღალტერი FINA-ში არ ასახავს
            და სინქრონიზაცია არ მოიტანს.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setMissingMode(false)}
              disabled={saving}
              className="rounded-full px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              უკან
            </button>
            <button
              type="button"
              onClick={handleOutOfStock}
              disabled={saving || missingIds.size === 0}
              className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "..." : "გაუქმება — არ არის მარაგში"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "..." : "მარაგშია — დადასტურება"}
          </button>
          <button
            type="button"
            onClick={() => setMissingMode(true)}
            disabled={saving}
            className="rounded-full border border-destructive px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-red-500/10 disabled:opacity-50"
          >
            არ არის მარაგში
          </button>
        </div>
      )}
    </div>
  );
}
