"use client";

import { useRef, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatPrice } from "@/lib/format";
import { useVehiclePriceDisplay } from "@/lib/useVehiclePriceDisplay";
import { WishlistButton } from "@/components/shared/WishlistButton";
import { CompareButton } from "@/components/shared/CompareButton";
import { AddToCartButton } from "@/components/shared/AddToCartButton";
import { ShowroomPurchaseNotice } from "@/components/shared/ShowroomPurchaseNotice";
import { MobileActionBar } from "@/components/shared/MobileActionBar";
import { ShowroomContactActions } from "./ShowroomContactActions";
import { isVehicleListingHeld, type VehicleListing } from "@/lib/api/vehicle-listings";
import type { Category } from "@/lib/api/categories";
import { Breadcrumb } from "../Breadcrumb";
import { ProductGallery } from "../product-detail/ProductGallery";
import { VehicleSpecs } from "./VehicleSpecs";
import { CurrencyToggleButton } from "../CurrencyToggleButton";

export function VehicleListingDetailPage({
  listing,
  breadcrumbChain,
  purchasableOnline,
  similarListings,
  descriptionHtml,
  pageUrl,
  whatsappPhone,
  whatsappChatEnabled,
}: {
  listing: VehicleListing;
  breadcrumbChain: Category[];
  // False when the listing's category is switched off for online purchase
  // (admin) — "visit the showroom" instead of add-to-cart.
  purchasableOnline: boolean;
  // Streamed server section (see the route page) — the listing itself
  // doesn't wait for the similar-listings query.
  similarListings: ReactNode;
  // Current locale's description, sanitized on the server (see
  // ProductDetailPage's identical prop).
  descriptionHtml: string | null;
  // For the "call me back" / WhatsApp actions on a showroom-only listing.
  pageUrl: string;
  whatsappPhone: string | null;
  whatsappChatEnabled: boolean;
}) {
  const t = useTranslations("VehicleListingDetail");
  const tShop = useTranslations("Shop");
  const tCart = useTranslations("Cart");

  const locale = useLocale() as "ka" | "en" | "ru";
  const outOfStock = listing.stockQuantity === 0;
  // RESERVED/SOLD by staff while still in stock — no add-to-cart, the
  // status name instead, contact actions still offered.
  const held = isVehicleListingHeld(listing);
  const statusName = { ka: listing.status.nameKa, en: listing.status.nameEn, ru: listing.status.nameRu }[locale];
  const canBuyOnline = purchasableOnline && !held;
  const buyRowRef = useRef<HTMLDivElement>(null);
  const priceDisplay = useVehiclePriceDisplay(listing.priceCurrency);
  const title = [listing.vehicleCatalog.model.name, listing.vehicleCatalog.variant]
    .filter(Boolean)
    .join(" ");

  const images = listing.images.map((image) => ({ url: image.imageUrl, variantId: null }));
  const preferredImage = listing.images[0]?.imageUrl ?? listing.vehicleCatalog.imageUrl ?? null;

  return (
    <div className="mx-auto max-w-site px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumb chain={breadcrumbChain} currentLabel={title} />

      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2">
        <ProductGallery images={images} preferredImage={preferredImage} alt={title} />

        <div className="flex flex-col gap-5">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {listing.vehicleCatalog.brand.name} · {listing.year}
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{title}</h1>

          <div className="flex flex-wrap items-center gap-3">
            {listing.activeDiscount ? (
              <>
                <span className="text-lg text-muted-foreground line-through">
                  {formatPrice(priceDisplay.convert(listing.price), priceDisplay.displayCurrency)}
                </span>
                <span className="text-2xl font-bold text-primary-text">
                  {formatPrice(
                    priceDisplay.convert(listing.activeDiscount.discountPrice),
                    priceDisplay.displayCurrency,
                  )}
                </span>
              </>
            ) : (
              <span className="text-2xl font-bold text-primary-text">
                {formatPrice(priceDisplay.convert(listing.price), priceDisplay.displayCurrency)}
              </span>
            )}
            {priceDisplay.canToggle && (
              <CurrencyToggleButton
                label={tShop("toggleCurrency")}
                targetCurrency={priceDisplay.targetCurrency}
                onClick={() => priceDisplay.toggle()}
              />
            )}
            {(outOfStock || held) && (
              <span className="rounded-full bg-foreground/80 px-2.5 py-1 text-xs font-semibold text-background">
                {held ? statusName : t("outOfStock")}
              </span>
            )}
          </div>

          <div ref={buyRowRef} className="flex flex-wrap items-center gap-3">
            {canBuyOnline ? (
              <AddToCartButton
                itemType="VEHICLE_LISTING"
                id={listing.id}
                stockQuantity={listing.stockQuantity}
                disabled={outOfStock}
                labelAdd={tCart("addToCart")}
                labelAdded={tCart("addedToCart")}
                labelOutOfStock={tCart("outOfStock")}
                errorMessage={tCart("addError")}
              />
            ) : (
              !outOfStock && (
                <>
                  <ShowroomContactActions
                    listingId={listing.id}
                    itemTitle={`${listing.vehicleCatalog.brand.name} ${title} ${listing.year}`}
                    pageUrl={pageUrl}
                    whatsappPhone={whatsappPhone}
                    whatsappChatEnabled={whatsappChatEnabled}
                  />
                  {!held && <ShowroomPurchaseNotice label={tCart("visitShowroom")} />}
                </>
              )
            )}
            <WishlistButton
              itemType="VEHICLE_LISTING"
              id={listing.id}
              variant="button"
              labelSave={tShop("wishlistSaveLabel")}
              labelSaved={tShop("wishlistSavedLabel")}
            />
            <CompareButton
              itemType="VEHICLE_LISTING"
              id={listing.id}
              variant="button"
              labelAdd={tShop("compareAddLabel")}
              labelAdded={tShop("compareAddedLabel")}
            />
          </div>

          <VehicleSpecs listing={listing} />
        </div>
      </div>

      {canBuyOnline && (
        <MobileActionBar targetRef={buyRowRef}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-muted-foreground">{title}</p>
            <p className="text-base font-bold text-primary-text">
              {formatPrice(
                priceDisplay.convert(listing.activeDiscount?.discountPrice ?? listing.price),
                priceDisplay.displayCurrency,
              )}
            </p>
          </div>
          <AddToCartButton
            itemType="VEHICLE_LISTING"
            id={listing.id}
            stockQuantity={listing.stockQuantity}
            disabled={outOfStock}
            labelAdd={tCart("addToCart")}
            labelAdded={tCart("addedToCart")}
            labelOutOfStock={tCart("outOfStock")}
            errorMessage={tCart("addError")}
            className="shrink-0"
          />
        </MobileActionBar>
      )}

      {descriptionHtml && (
        <section className="mt-14 border-t border-border pt-8">
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {t("descriptionHeading")}
          </h2>
          <div
            className="mt-5 text-base leading-7 text-foreground [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:text-base [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p:last-child]:mb-0 [&_p]:mb-4 [&_ul]:list-disc"
            // Already sanitized on the server (the route page) — see
            // descriptionHtml's prop comment.
            dangerouslySetInnerHTML={{ __html: descriptionHtml }}
          />
        </section>
      )}

      {similarListings}
    </div>
  );
}
