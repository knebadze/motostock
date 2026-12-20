"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { resolveMediaUrl } from "@/lib/api/client";
import { formatPrice } from "@/lib/format";
import { WishlistButton } from "@/components/shared/WishlistButton";
import { CompareButton } from "@/components/shared/CompareButton";
import type { ProductListItem } from "@/lib/api/products";
import type { ViewMode } from "./ViewModeToggle";
import { useActiveVehicle, useFitsActiveVehicle } from "@/components/garage/ActiveVehicleContext";

export function ProductCard({
  product,
  layout,
  wishlistItemId,
  onWishlistChange,
  compareItemId,
  onCompareChange,
  imageSizes,
}: {
  product: ProductListItem;
  layout: ViewMode;
  // Passed by WishlistManager (every card there is wishlisted by
  // definition) or by a grid using useCollectionStatusMap to batch the
  // lookup across every card at once — see WishlistButton's own prop
  // comment for what each possible value means.
  wishlistItemId?: number | null | "pending";
  onWishlistChange?: (wishlisted: boolean) => void;
  // Same idea as wishlistItemId/onWishlistChange, passed by CompareManager
  // or a batching grid.
  compareItemId?: number | null | "pending";
  onCompareChange?: (compared: boolean) => void;
  // `sizes` for the card's image when it sits in a fixed-width slot
  // (carousels: see Carousel.tsx's CAROUSEL_CARD_IMAGE_SIZES) instead of a
  // fluid grid column — the default would make phones download an image
  // ~3x wider than the card.
  imageSizes?: string;
}) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const t = useTranslations("Shop");
  const tGarage = useTranslations("GarageHub");
  const activeVehicle = useActiveVehicle();
  const fitsActiveVehicle = useFitsActiveVehicle(product.id);
  const imageUrl = resolveMediaUrl(product.imageUrl);
  const outOfStock = product.totalStock === 0;
  const { activeDiscount } = product;

  return (
    // Not a <Link> itself — WishlistButton/CompareButton render real
    // <button>s, and a <button> nested inside an <a> is invalid HTML
    // (interactive content inside interactive content), which browsers
    // parse inconsistently and assistive tech announces incoherently. The
    // "stretched link" pattern below keeps the whole-card-is-clickable
    // behavior without nesting: an absolutely-positioned, content-less
    // Link covers the card as a sibling, and the actual visible content
    // sits on top with pointer-events-none so clicks fall through to the
    // Link everywhere except the two buttons, which opt back in with
    // pointer-events-auto and already stopPropagation their own clicks.
    <div
      className={`group relative h-full rounded-xl border border-border bg-card p-2.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary hover:shadow-lg sm:rounded-2xl sm:p-4 ${
        layout === "list" ? "flex items-center gap-3 sm:gap-4" : "flex flex-col gap-2 sm:gap-3"
      }`}
    >
      <Link
        href={`/${product.category.slug}/${product.slug}`}
        aria-label={product.name[locale]}
        className="absolute inset-0"
      />
      <div
        className={`pointer-events-none ${
          layout === "list"
            ? "relative size-24 shrink-0 overflow-hidden rounded-xl bg-muted"
            : "relative aspect-square w-full overflow-hidden rounded-xl bg-muted"
        }`}
      >
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={product.name[locale]}
            fill
            sizes={layout === "list" ? "96px" : (imageSizes ?? "(min-width: 1280px) 200px, (min-width: 1024px) 220px, (min-width: 640px) 33vw, 50vw")}
            className="object-cover"
          />
        ) : (
          <div className="size-full border border-dashed border-border" />
        )}
        {outOfStock && (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-foreground/80 px-1.5 py-0.5 text-[11px] font-semibold text-background shadow-sm sm:px-2 sm:text-xs">
            {t("outOfStock")}
          </span>
        )}
        {activeDiscount && (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-sm sm:px-2 sm:text-xs">
            {t("discountBadge")}
          </span>
        )}
        <WishlistButton
          itemType="PRODUCT"
          id={product.id}
          initialWishlistItemId={wishlistItemId}
          onChange={onWishlistChange}
          labelSave={t("wishlistSaveLabel")}
          labelSaved={t("wishlistSavedLabel")}
          className="pointer-events-auto absolute bottom-1.5 right-1.5"
        />
        <CompareButton
          itemType="PRODUCT"
          id={product.id}
          initialCompareItemId={compareItemId}
          onChange={onCompareChange}
          labelAdd={t("compareAddLabel")}
          labelAdded={t("compareAddedLabel")}
          className="pointer-events-auto absolute bottom-1.5 left-1.5"
        />
      </div>

      <div className="pointer-events-none flex flex-1 flex-col justify-between gap-1">
        <div className="flex flex-col gap-1">
          {product.productBrand && (
            <span className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">
              {product.productBrand.name}
            </span>
          )}
          <span className="line-clamp-2 min-h-10 text-sm font-semibold leading-snug text-foreground sm:min-h-12 sm:text-base sm:leading-normal">
            {product.name[locale]}
          </span>
          {fitsActiveVehicle && activeVehicle && (
            <span
              className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success sm:text-xs"
              title={tGarage("fitsVehicle", { vehicle: activeVehicle.label })}
            >
              ✓ {tGarage("fits")}
              <span className="sr-only">: {activeVehicle.label}</span>
            </span>
          )}
        </div>
        {activeDiscount ? (
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-xs text-muted-foreground line-through sm:text-sm">
              {formatPrice(activeDiscount.price)}
            </span>
            <span className="text-base font-bold text-primary-text sm:text-lg">
              {formatPrice(activeDiscount.discountPrice)}
            </span>
          </div>
        ) : (
          <span className="text-base font-bold text-primary-text sm:text-lg">
            {product.minPrice != null ? formatPrice(product.minPrice) : "—"}
          </span>
        )}
      </div>
    </div>
  );
}
