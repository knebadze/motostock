"use client";

import Image from "next/image";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { resolveMediaUrl } from "@/lib/api/client";
import { formatPrice } from "@/lib/format";
import type { ProductListItem } from "@/lib/api/products";

// Homepage "ბოლოს ნანახი": compact horizontal cards (photo on the left, name
// and price on the right) — a quick way back to what the visitor looked at,
// lighter than the full product cards of the other carousels. Four per row
// on desktop; more than fit scroll sideways (snapping), as on phones.
export function RecentlyViewedSection({ title, products }: { title: string; products: ProductListItem[] }) {
  const locale = useLocale() as "ka" | "en" | "ru";
  if (products.length === 0) return null;

  return (
    <section className="mx-auto max-w-site px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h2>
      <ul className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:mt-5 sm:gap-4 sm:px-0">
        {products.map((product) => {
          const imageUrl = resolveMediaUrl(product.imageUrl);
          const { activeDiscount } = product;
          const name = product.name[locale];
          return (
            <li
              key={product.id}
              className="w-[78%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)]"
            >
              <Link
                href={`/${product.category.slug}/${product.slug}`}
                className="group flex h-full items-center gap-4 rounded-2xl bg-muted/70 p-2 transition-colors hover:bg-muted"
              >
                <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-background sm:size-28">
                  {imageUrl && (
                    <Image
                      src={imageUrl}
                      alt=""
                      fill
                      sizes="112px"
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5 pr-2">
                  <span className="line-clamp-2 text-sm font-semibold text-foreground sm:text-base">{name}</span>
                  {activeDiscount ? (
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-lg font-bold text-foreground sm:text-xl">
                        {formatPrice(activeDiscount.discountPrice)}
                      </span>
                      <span className="text-xs text-muted-foreground line-through">{formatPrice(activeDiscount.price)}</span>
                    </span>
                  ) : (
                    <span className="text-lg font-bold text-foreground sm:text-xl">
                      {product.minPrice != null ? formatPrice(product.minPrice) : "—"}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
