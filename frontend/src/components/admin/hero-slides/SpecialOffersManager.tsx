"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { RowActions } from "@/components/shared/RowActions";
import {
  deleteSpecialOffer,
  listSpecialOffers,
  reorderSpecialOffers,
  type SpecialOffer,
} from "@/lib/api/special-offers";
import type { Collection } from "@/lib/api/collections";
import type { Category } from "@/lib/api/categories";
import type { ProductBrand } from "@/lib/api/product-brands";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { SpecialOfferFormModal } from "./SpecialOfferFormModal";

const LINK_TYPE_LABELS: Record<SpecialOffer["linkType"], string> = {
  COLLECTION: "კოლექცია",
  BULK_EVENT: "ფასდაკლების ივენთი",
  PROMO_CODE: "პრომოკოდი",
  SALE: "ფასდაკლებული პროდუქტები",
  CUSTOM: "სხვა ბმული",
};

function statusBadge(offer: SpecialOffer) {
  const today = new Date().toISOString().slice(0, 10);
  const [label, className] = offer.isLive
    ? ["ჩანს", "bg-green-500/15 text-success"]
    : !offer.isActive
      ? ["გამორთული", "bg-muted text-muted-foreground"]
      : offer.startDate > today
        ? [`იწყება ${offer.startDate}`, "bg-primary/15 text-primary-text"]
        : offer.endDate < today
          ? ["ვადაგასული", "bg-destructive/10 text-destructive"]
          : ["ბმული აღარ მოქმედებს", "bg-destructive/10 text-destructive"];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>{label}</span>;
}

export function SpecialOffersManager({
  initialOffers,
  collections,
  categories,
  productBrands,
}: {
  initialOffers: SpecialOffer[];
  collections: Collection[];
  categories: Category[];
  productBrands: ProductBrand[];
}) {
  const [offers, setOffers] = useState(initialOffers);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SpecialOffer | null>(null);
  const [deleting, setDeleting] = useState<SpecialOffer | null>(null);
  const [reordering, setReordering] = useState(false);

  async function refresh() {
    try {
      setOffers(await listSpecialOffers());
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "სიის განახლება ვერ მოხერხდა");
    }
  }

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= offers.length) return;
    const ids = offers.map((offer) => offer.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setReordering(true);
    try {
      setOffers(await reorderSpecialOffers(ids));
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "რიგის შეცვლა ვერ მოხერხდა");
    } finally {
      setReordering(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <p className="max-w-2xl text-sm text-muted-foreground">
          დროებითი ბანერები მთავარი გვერდის „სპეციალური შეთავაზებების“ სექციაში — ორი რიგში. თუ რიგში ერთი დარჩა, ის
          მთელ სიგანეზე გაიშლება გრძელი სურათით. ვადის გასვლისას შეთავაზება ავტომატურად იშლება. სექციის ადგილს
          მთავარ გვერდზე „გვერდის სექციებში“ განსაზღვრავთ.
        </p>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          + შეთავაზების დამატება
        </button>
      </div>

      {offers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          შეთავაზება ჯერ არ არის.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {offers.map((offer, index) => {
            const imageUrl = resolveMediaUrl(offer.imageUrl);
            return (
              <li key={offer.id} className="flex items-center gap-4 rounded-xl border border-border bg-card p-3">
                <div className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => void move(index, -1)}
                    disabled={index === 0 || reordering}
                    aria-label="ზემოთ"
                    className="rounded px-1.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => void move(index, 1)}
                    disabled={index === offers.length - 1 || reordering}
                    aria-label="ქვემოთ"
                    className="rounded px-1.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                  >
                    ▼
                  </button>
                </div>
                <div
                  className="relative aspect-3/1 w-36 shrink-0 overflow-hidden rounded-lg"
                  style={{ backgroundColor: offer.backgroundColor }}
                >
                  {imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageUrl} alt="" className="size-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {offer.title.ka}
                    {offer.highlight && <span className="text-primary-text"> · {offer.highlight.ka}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {LINK_TYPE_LABELS[offer.linkType]} · {offer.startDate} — {offer.endDate}
                    {" · "}
                    {offer.clickCount} დაკლიკება
                    {!offer.wideImageUrl && " · გრძელი სურათი არ აქვს"}
                  </p>
                </div>
                {statusBadge(offer)}
                <RowActions
                  onEdit={() => {
                    setEditing(offer);
                    setFormOpen(true);
                  }}
                  onDelete={() => setDeleting(offer)}
                />
              </li>
            );
          })}
        </ul>
      )}

      <SpecialOfferFormModal
        key={`${editing?.id ?? "new"}-${formOpen}`}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => void refresh()}
        offer={editing}
        collections={collections}
        categories={categories}
        productBrands={productBrands}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="შეთავაზების წაშლა"
        message={
          <>
            დარწმუნებული ხართ, რომ გსურთ წაშალოთ შეთავაზება{" "}
            <span className="font-semibold text-foreground">{deleting?.title.ka}</span>? ამ მოქმედების გაუქმება
            შეუძლებელია.
          </>
        }
        successMessage="შეთავაზება წაიშალა"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteSpecialOffer(deleting.id);
          await refresh();
        }}
      />
    </div>
  );
}
