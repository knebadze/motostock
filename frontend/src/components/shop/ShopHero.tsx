"use client";

import { useLocale } from "next-intl";
import { resolveMediaUrl } from "@/lib/api/client";
import type { Category } from "@/lib/api/categories";
import { PageHero } from "@/components/shared/PageHero";
import { Breadcrumb } from "./Breadcrumb";

// The shop's category banner — the shared left-aligned PageHero (same look
// as the service/about/contact banners: text on the left over a
// left-to-right fade, even dim on phones).
export function ShopHero({
  category,
  breadcrumbChain,
}: {
  category: Category;
  breadcrumbChain: Category[];
}) {
  const locale = useLocale() as "ka" | "en" | "ru";
  // Deliberately not falling back to the small square category.imageUrl here —
  // that image is sized for admin-table/mega-menu thumbnails and looks
  // stretched/cropped when cover-fit into a wide hero banner.
  const imageUrl = resolveMediaUrl(category.bannerImageUrl) ?? undefined;

  return (
    <PageHero
      title={category.name[locale]}
      imageUrl={imageUrl}
      align="start"
      breadcrumb={<Breadcrumb chain={breadcrumbChain} variant={imageUrl ? "dark" : "light"} align="start" />}
    />
  );
}
