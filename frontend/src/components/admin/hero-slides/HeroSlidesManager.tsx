"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Toggle } from "@/components/shared/Toggle";
import { useOptimisticToggle } from "@/components/shared/useOptimisticToggle";
import {
  deleteHeroSlide,
  listHeroSlides,
  reorderHeroSlides,
  updateHeroSlide,
  type HeroSlide,
} from "@/lib/api/hero-slides";
import type { Category } from "@/lib/api/categories";
import type { ProductBrand } from "@/lib/api/product-brands";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { HERO_SLIDE_TYPE_SHORT_LABELS as TYPE_LABELS } from "@/lib/hero-slide-labels";
import { HeroSlideFormModal } from "./HeroSlideFormModal";
import type { Collection } from "@/lib/api/collections";

// Why a promo-code / event slide is held off the homepage even when its own
// switch is on (mirrors the backend's isEffectivelyActive) — otherwise the
// switch just snaps back off with no explanation.
function campaignHoldReason(slide: HeroSlide): string | null {
  if (slide.endDate && slide.endDate < new Date().toISOString().slice(0, 10)) return "ვადა ამოიწურა";
  if (slide.type === "COLLECTION") {
    if (!slide.collection) return "კოლექცია წაშლილია";
    if (!slide.collection.isLive) return "კოლექცია ახლა არ ჩანს";
    return null;
  }
  const campaign = slide.promoCode ?? slide.bulkDiscountEvent;
  if (!campaign) return null;
  const today = new Date().toISOString().slice(0, 10);
  if (slide.promoCode && !slide.promoCode.isActive) return "პრომოკოდი გამორთულია";
  if (campaign.startDate.slice(0, 10) > today) return `იწყება ${campaign.startDate.slice(0, 10)}`;
  if (campaign.endDate.slice(0, 10) < today) return "ვადა ამოიწურა";
  if (!slide.imageUrl) return "სურათი არ აქვს";
  return null;
}

export function HeroSlidesManager({
  initialSlides,
  categories,
  productBrands,
  collections,
}: {
  initialSlides: HeroSlide[];
  categories: Category[];
  productBrands: ProductBrand[];
  collections: Collection[];
}) {
  const [slides, setSlides] = useState(initialSlides);
  const [formOpen, setFormOpen] = useState(false);
  const [editingSlide, setEditingSlide] = useState<HeroSlide | null>(null);
  const [deletingSlide, setDeletingSlide] = useState<HeroSlide | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);

  async function refresh() {
    try {
      setSlides(await listHeroSlides());
    } catch (error) {
      const message =
        error instanceof ApiRequestError ? error.message : "სიის განახლება ვერ მოხერხდა";
      toast.error(message);
    }
  }

  function openCreateModal() {
    setEditingSlide(null);
    setFormOpen(true);
  }

  function openEditModal(slide: HeroSlide) {
    setEditingSlide(slide);
    setFormOpen(true);
  }

  const handleToggleActive = useOptimisticToggle(slides, setSlides, updateHeroSlide);

  async function handleDrop(targetId: number) {
    const currentDraggedId = draggedId;
    setDraggedId(null);
    if (currentDraggedId === null || currentDraggedId === targetId) return;

    const order = slides.map((slide) => slide.id);
    const fromIndex = order.indexOf(currentDraggedId);
    const toIndex = order.indexOf(targetId);
    const nextOrder = [...order];
    nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, currentDraggedId);

    const previous = slides;
    setSlides(nextOrder.map((id) => slides.find((slide) => slide.id === id)!));

    try {
      setSlides(await reorderHeroSlides(nextOrder));
    } catch (error) {
      setSlides(previous);
      const message =
        error instanceof ApiRequestError ? error.message : "დალაგების შენახვა ვერ მოხერხდა";
      toast.error(message);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold tracking-tight">მთავარი სლაიდერი</h2>
        <button
          type="button"
          onClick={openCreateModal}
          className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          + სლაიდის დამატება
        </button>
      </div>

      <p className="mt-2 text-sm text-muted-foreground">
        გადაათრიეთ სლაიდები ერთმანეთში მთავარ გვერდზე გამოსაჩენი თანმიმდევრობის დასალაგებლად.
      </p>

      <div className="mt-6 flex flex-col gap-3">
        {slides.length === 0 && (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            სლაიდი არ არის დამატებული
          </p>
        )}

        {slides.map((slide) => {
          const previewUrl = resolveMediaUrl(slide.imageUrl);
          return (
            <div
              key={slide.id}
              draggable
              onDragStart={() => setDraggedId(slide.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => handleDrop(slide.id)}
              className="flex cursor-grab items-center gap-4 rounded-xl border border-border bg-card p-3 shadow-sm active:cursor-grabbing"
            >
              <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="" className="size-full object-cover" />
                ) : (
                  <div className="size-full border border-dashed border-border" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {TYPE_LABELS[slide.type]}
                </span>
                <p className="mt-1 truncate font-semibold text-foreground">{slide.title.ka}</p>
                {slide.buttonLabel && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{slide.clickCount} დაკლიკება ღილაკზე</p>
                )}
                {slide.endDate && (
                  <p className="mt-0.5 text-xs text-muted-foreground">დასრულება: {slide.endDate}</p>
                )}
                {campaignHoldReason(slide) && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    მთავარ გვერდზე არ ჩანს: {campaignHoldReason(slide)}
                  </p>
                )}
              </div>

              <Toggle
                checked={slide.isActive}
                onChange={(checked) => handleToggleActive(slide, checked)}
                label={`${slide.title.ka} — აქტიურობა`}
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(slide)}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  რედაქტირება
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingSlide(slide)}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-destructive transition-colors hover:bg-red-500/10"
                >
                  წაშლა
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <HeroSlideFormModal
        key={`${editingSlide?.id ?? "new"}-${formOpen}`}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => refresh()}
        slide={editingSlide}
        categories={categories}
        productBrands={productBrands}
        collections={collections}
      />

      <ConfirmDialog
        open={deletingSlide !== null}
        onClose={() => setDeletingSlide(null)}
        title="სლაიდის წაშლა"
        message={
          <>
            დარწმუნებული ხართ, რომ გსურთ წაშალოთ{" "}
            <span className="font-semibold text-foreground">{deletingSlide?.title.ka}</span>? ამ
            მოქმედების გაუქმება შეუძლებელია.
          </>
        }
        successMessage="სლაიდი წაიშალა"
        onConfirm={async () => {
          if (!deletingSlide) return;
          await deleteHeroSlide(deletingSlide.id);
          await refresh();
        }}
      />
    </div>
  );
}
