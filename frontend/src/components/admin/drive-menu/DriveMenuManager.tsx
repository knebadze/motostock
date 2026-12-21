"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Toggle } from "@/components/shared/Toggle";
import { useOptimisticToggle } from "@/components/shared/useOptimisticToggle";
import {
  deleteDriveMenuItem,
  listDriveMenuItems,
  reorderDriveMenuItems,
  updateDriveMenuItem,
  type DriveMenuItem,
} from "@/lib/api/drive-menu";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { formatPrice } from "@/lib/format";
import { DriveMenuItemFormModal } from "./DriveMenuItemFormModal";

// The Drive café menu shown on the public /drive page: name (3 languages),
// price, photo, on/off, order (drag and drop) — same pattern as the team list.
export function DriveMenuManager({ initialItems }: { initialItems: DriveMenuItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DriveMenuItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<DriveMenuItem | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);

  async function refresh() {
    try {
      setItems(await listDriveMenuItems());
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "სიის განახლება ვერ მოხერხდა");
    }
  }

  const handleToggleActive = useOptimisticToggle(items, setItems, updateDriveMenuItem);

  async function handleDrop(targetId: number) {
    const currentDraggedId = draggedId;
    setDraggedId(null);
    if (currentDraggedId === null || currentDraggedId === targetId) return;
    const order = items.map((item) => item.id);
    const nextOrder = [...order];
    nextOrder.splice(order.indexOf(currentDraggedId), 1);
    nextOrder.splice(order.indexOf(targetId), 0, currentDraggedId);
    const previous = items;
    setItems(nextOrder.map((id) => items.find((item) => item.id === id)!));
    try {
      setItems(await reorderDriveMenuItems(nextOrder));
    } catch (error) {
      setItems(previous);
      toast.error(error instanceof ApiRequestError ? error.message : "დალაგების შენახვა ვერ მოხერხდა");
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold tracking-tight">Drive — მენიუ</h2>
        <button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setFormOpen(true);
          }}
          className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          + პოზიციის დამატება
        </button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        ეს მენიუ ჩანს საიტის Drive გვერდზე. გადაათრიეთ პოზიციები თანმიმდევრობის შესაცვლელად.
      </p>

      <div className="mt-6 flex flex-col gap-3">
        {items.length === 0 && (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            მენიუ ცარიელია
          </p>
        )}
        {items.map((item) => {
          const imageUrl = resolveMediaUrl(item.imageUrl);
          return (
            <div
              key={item.id}
              draggable
              onDragStart={() => setDraggedId(item.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => handleDrop(item.id)}
              className="flex cursor-grab items-center gap-4 rounded-xl border border-border bg-card p-3 shadow-sm active:cursor-grabbing"
            >
              <div className="size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <div className="size-full border border-dashed border-border" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-foreground">{item.name.ka}</p>
                <p className="text-sm text-muted-foreground">{formatPrice(item.price)}</p>
              </div>
              <Toggle
                checked={item.isActive}
                onChange={(checked) => handleToggleActive(item, checked)}
                label={`${item.name.ka} — ჩანს საიტზე`}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(item);
                    setFormOpen(true);
                  }}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  რედაქტირება
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingItem(item)}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-destructive transition-colors hover:bg-red-500/10"
                >
                  წაშლა
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <DriveMenuItemFormModal
        key={`${editingItem?.id ?? "new"}-${formOpen}`}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => refresh()}
        item={editingItem}
      />

      <ConfirmDialog
        open={deletingItem !== null}
        onClose={() => setDeletingItem(null)}
        title="პოზიციის წაშლა"
        message={
          <>
            დარწმუნებული ხართ, რომ გსურთ წაშალოთ{" "}
            <span className="font-semibold text-foreground">{deletingItem?.name.ka}</span>? ამ მოქმედების გაუქმება
            შეუძლებელია.
          </>
        }
        successMessage="პოზიცია წაიშალა"
        onConfirm={async () => {
          if (!deletingItem) return;
          await deleteDriveMenuItem(deletingItem.id);
          await refresh();
        }}
      />
    </div>
  );
}
