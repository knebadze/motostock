"use client";

import { useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatPrice, pickLookupName } from "@/lib/format";
import { WishlistButton } from "@/components/shared/WishlistButton";
import { CompareButton } from "@/components/shared/CompareButton";
import { AddToCartButton } from "@/components/shared/AddToCartButton";
import { ShowroomPurchaseNotice } from "@/components/shared/ShowroomPurchaseNotice";
import { MobileActionBar } from "@/components/shared/MobileActionBar";
import type {
  ProductDetail,
  ProductFitmentRuleSummary,
  ProductVariantDetail,
} from "@/lib/api/products";
import type { Category } from "@/lib/api/categories";
import { Breadcrumb } from "../Breadcrumb";
import { ProductGallery } from "./ProductGallery";
import { VariantPicker } from "./VariantPicker";
import { ProductSpecs } from "./ProductSpecs";
import { BuyTogether } from "./BuyTogether";
import { BackInStockForm } from "./BackInStockForm";

// The thumbnail strip always shows every photo across every variant (plus
// the product's own image as a fallback) so it stays populated and browsable
// no matter what's currently selected above. Each thumbnail keeps a link to
// the variant it belongs to, so picking one also selects that variant's
// color/size (and vice versa).
function collectGalleryImages(product: ProductDetail): { url: string; variantId: number | null }[] {
  const byUrl = new Map<string, number>();
  for (const variant of product.variants) {
    for (const image of variant.images) {
      if (!byUrl.has(image.imageUrl)) byUrl.set(image.imageUrl, variant.id);
    }
  }

  if (byUrl.size > 0) {
    return Array.from(byUrl, ([url, variantId]) => ({ url, variantId }));
  }
  return product.imageUrl ? [{ url: product.imageUrl, variantId: null }] : [];
}

// Rule-based compatibility (category/spec/all) is summarized as one badge
// each, not enumerated into individual vehicles — an "all vehicles" rule
// would otherwise mean listing hundreds of catalog rows.
function fitmentRuleLabel(
  rule: ProductFitmentRuleSummary,
  locale: "ka" | "en" | "ru",
  allVehiclesLabel: string,
): string {
  if (rule.type === "ALL") return allVehiclesLabel;
  if (rule.type === "CATEGORY") return rule.category?.name[locale] ?? "";
  const fieldLabel = rule.specFieldLabel?.[locale] ?? "";
  const value = rule.specValue ? pickLookupName(rule.specValue, locale) : "";
  return `${fieldLabel}: ${value}`;
}

// The hero image, on the other hand, should track the current selection: the
// selected variant's own photo if it has one; otherwise another size in the
// same color (the picture shows the color, not the size); otherwise the
// product's own image.
function resolvePreferredImage(
  product: ProductDetail,
  selectedVariant: ProductVariantDetail | null,
): string | null {
  if (selectedVariant && selectedVariant.images.length > 0) {
    return selectedVariant.images[0].imageUrl;
  }

  if (selectedVariant?.color) {
    const sameColor = product.variants.find(
      (variant) => variant.color?.id === selectedVariant.color!.id && variant.images.length > 0,
    );
    if (sameColor) return sameColor.images[0].imageUrl;
  }

  return product.imageUrl ?? null;
}

export function ProductDetailPage({
  product,
  breadcrumbChain,
  purchasableOnline,
  vehicleFitmentEnabled,
  onlinePurchaseBlockedCategoryIds,
  companionRecommendations,
  similarRecommendations,
  descriptionHtml,
  fitBadge,
  deliveryInfo,
}: {
  product: ProductDetail;
  // The current locale's description, sanitized on the server — so this
  // client component (and the browser) never loads DOMPurify, and the
  // other two languages' descriptions aren't serialized into the page.
  descriptionHtml: string | null;
  breadcrumbChain: Category[];
  // False when the product's category is switched off for online purchase
  // (admin) — "visit the showroom" instead of add-to-cart. The id list is
  // every such category, for the buy-together companions.
  purchasableOnline: boolean;
  onlinePurchaseBlockedCategoryIds: number[];
  // False for a vehicle-independent category (Category.vehicleFitmentEnabled
  // off, e.g. helmets) — no "compatible vehicles" list.
  vehicleFitmentEnabled: boolean;
  // Server-rendered, streamed sections (see the route page's
  // <Suspense>-wrapped recommendation components) — the gallery, price and
  // add-to-cart no longer wait for the recommendation queries.
  companionRecommendations: ReactNode;
  similarRecommendations: ReactNode;
  // "Fits your bike?" badge (fitment categories with fitment data only)
  // and the delivery/pickup/returns block (purchasable products only) —
  // null when not applicable.
  fitBadge: ReactNode;
  deliveryInfo: ReactNode;
}) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const t = useTranslations("ProductDetail");
  const tShop = useTranslations("Shop");
  const tCart = useTranslations("Cart");

  const defaultVariant =
    product.variants.find((variant) => variant.stockQuantity > 0) ?? product.variants[0] ?? null;
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(
    defaultVariant?.id ?? null,
  );
  const selectedVariant =
    product.variants.find((variant) => variant.id === selectedVariantId) ?? defaultVariant;

  const outOfStock = !selectedVariant || selectedVariant.stockQuantity === 0;
  // The add-to-cart row — the mobile sticky bar shows once it scrolls away.
  const buyRowRef = useRef<HTMLDivElement>(null);
  const images = collectGalleryImages(product);
  const preferredImage = resolvePreferredImage(product, selectedVariant);

  return (
    <div className="mx-auto max-w-site px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumb chain={breadcrumbChain} currentLabel={product.name[locale]} />

      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2">
        <ProductGallery
          images={images}
          preferredImage={preferredImage}
          onSelectVariant={setSelectedVariantId}
          alt={product.name[locale]}
        />

        <div className="flex flex-col gap-5">
          {product.productBrand && (
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {product.productBrand.name}
            </span>
          )}
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {product.name[locale]}
          </h1>

          {selectedVariant && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-3">
                {selectedVariant.activeDiscount ? (
                  <>
                    <span className="text-lg text-muted-foreground line-through">
                      {formatPrice(selectedVariant.price)}
                    </span>
                    <span className="text-2xl font-bold text-primary-text">
                      {formatPrice(selectedVariant.activeDiscount.discountPrice)}
                    </span>
                  </>
                ) : (
                  <span className="text-2xl font-bold text-primary-text">
                    {formatPrice(selectedVariant.price)}
                  </span>
                )}
                {outOfStock && (
                  <span className="rounded-full bg-foreground/80 px-2.5 py-1 text-xs font-semibold text-background">
                    {t("outOfStock")}
                  </span>
                )}
              </div>
              {!outOfStock && selectedVariant.lowStockQuantity != null && (
                <span className="flex items-center gap-1.5 text-sm font-medium text-primary-text">
                  <span className="size-1.5 rounded-full bg-primary" />
                  {t("lowStock", { count: selectedVariant.lowStockQuantity })}
                </span>
              )}
            </div>
          )}

          {product.variants.length > 1 && selectedVariant && (
            <VariantPicker
              variants={product.variants}
              sizeLabel={product.sizeLabel?.[locale]}
              selectedVariant={selectedVariant}
              onSelect={setSelectedVariantId}
            />
          )}

          {fitBadge}

          <div ref={buyRowRef} className="flex flex-wrap items-center gap-3">
            {selectedVariant && !purchasableOnline && !outOfStock && (
              <ShowroomPurchaseNotice label={tCart("visitShowroom")} />
            )}
            {selectedVariant && purchasableOnline && (
              <AddToCartButton
                itemType="PRODUCT_VARIANT"
                id={selectedVariant.id}
                stockQuantity={selectedVariant.stockQuantity}
                disabled={outOfStock}
                labelAdd={tCart("addToCart")}
                labelAdded={tCart("addedToCart")}
                labelOutOfStock={tCart("outOfStock")}
                errorMessage={tCart("addError")}
              />
            )}
            <WishlistButton
              itemType="PRODUCT"
              id={product.id}
              variant="button"
              labelSave={tShop("wishlistSaveLabel")}
              labelSaved={tShop("wishlistSavedLabel")}
            />
            <CompareButton
              itemType="PRODUCT"
              id={product.id}
              variant="button"
              labelAdd={tShop("compareAddLabel")}
              labelAdded={tShop("compareAddedLabel")}
            />
          </div>

          {/* Out of stock → "notify me when it's back" (keyed: a variant
              switch starts a fresh form). */}
          {selectedVariant && outOfStock && (
            <BackInStockForm key={selectedVariant.id} productVariantId={selectedVariant.id} />
          )}

          {deliveryInfo}

          <ProductSpecs attributeValues={product.attributeValues} />

          {vehicleFitmentEnabled && (product.fitments.length > 0 || product.fitmentRules.length > 0) && (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {t("compatibleVehiclesHeading")}
              </h2>
              <ul className="flex flex-wrap gap-2 text-sm">
                {product.fitmentRules.map((rule) => (
                  <li
                    key={`rule-${rule.id}`}
                    className="rounded-full border border-primary/40 bg-primary/5 px-3 py-1 text-primary-text"
                  >
                    {fitmentRuleLabel(rule, locale, t("compatibleAllVehicles"))}
                  </li>
                ))}
                {product.fitments.map((fitment) => (
                  <li key={fitment.id} className="rounded-full border border-border px-3 py-1">
                    {fitment.brand.name} {fitment.model.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {selectedVariant && purchasableOnline && (
        <MobileActionBar targetRef={buyRowRef}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-muted-foreground">{product.name[locale]}</p>
            <p className="text-base font-bold text-primary-text">
              {formatPrice(selectedVariant.activeDiscount?.discountPrice ?? selectedVariant.price)}
            </p>
          </div>
          <AddToCartButton
            itemType="PRODUCT_VARIANT"
            id={selectedVariant.id}
            stockQuantity={selectedVariant.stockQuantity}
            disabled={outOfStock}
            labelAdd={tCart("addToCart")}
            labelAdded={tCart("addedToCart")}
            labelOutOfStock={tCart("outOfStock")}
            errorMessage={tCart("addError")}
            className="shrink-0"
          />
        </MobileActionBar>
      )}

      {purchasableOnline && (
        <BuyTogether product={product} blockedCategoryIds={onlinePurchaseBlockedCategoryIds} />
      )}
      {/* Description before the "bought together / also viewed" rows. */}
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

      {companionRecommendations}

      {similarRecommendations}
    </div>
  );
}
