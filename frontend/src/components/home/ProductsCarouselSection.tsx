"use client";

import { useMemo } from "react";
import { Carousel, CAROUSEL_CARD_IMAGE_SIZES } from "@/components/shared/Carousel";
import { ProductCard } from "@/components/shop/ProductCard";
import { getWishlistStatus } from "@/lib/api/wishlist";
import { getCompareStatus } from "@/lib/api/compare";
import { shouldCheckWishlistStatus, shouldCheckCompareStatus } from "@/lib/api/collection-status-gate";
import { useCollectionStatusMap, lookupProductStatus } from "@/components/shared/useCollectionStatusMap";
import type { ProductListItem } from "@/lib/api/products";

export function ProductsCarouselSection({
  title,
  products,
  header,
  emptyState,
}: {
  title: string;
  products: ProductListItem[];
  // Replaces the plain <h2> title (e.g. the garage section's navy bar).
  header?: React.ReactNode;
  // Rendered instead of nothing when there are no products.
  emptyState?: React.ReactNode;
}) {
  // One batched wishlist/compare status check for the whole carousel instead
  // of each ProductCard's own WishlistButton/CompareButton checking
  // individually — see useCollectionStatusMap's own comment.
  const productIds = useMemo(() => products.map((product) => product.id), [products]);
  const wishlistStatus = useCollectionStatusMap(
    getWishlistStatus,
    productIds,
    [],
    shouldCheckWishlistStatus,
  );
  const compareStatus = useCollectionStatusMap(getCompareStatus, productIds, [], shouldCheckCompareStatus);

  if (products.length === 0 && !emptyState) return null;

  return (
    <section className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
      {header ?? <h2 className="text-2xl font-bold tracking-tight">{title}</h2>}
      {products.length === 0 ? (
        <div className="mt-6">{emptyState}</div>
      ) : (
      <div className="mt-6">
        <Carousel
          items={products}
          getKey={(product) => product.id}
          renderItem={(product) => (
            <ProductCard
              product={product}
              layout="grid"
              imageSizes={CAROUSEL_CARD_IMAGE_SIZES}
              wishlistItemId={lookupProductStatus(wishlistStatus, product.id)}
              compareItemId={lookupProductStatus(compareStatus, product.id)}
            />
          )}
        />
      </div>
      )}
    </section>
  );
}
