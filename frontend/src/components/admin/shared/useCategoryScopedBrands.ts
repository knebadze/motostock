"use client";

import { useEffect, useMemo, useState } from "react";
import { listProductBrands, type ProductBrand } from "@/lib/api/product-brands";

type Option = { value: string; label: string };

// Brand dropdown options narrowed to the picked category: brands linked to
// the category, its ancestors or its subcategories (same scope the
// storefront uses). No category → every brand. An already-saved brand that
// falls outside the scope stays listed so editing never silently drops it.
// The returned options start with the "all brands" entry.
export function useCategoryScopedBrands(
  allBrands: ProductBrand[],
  categoryId: string,
  selectedBrandId: string,
  allLabel = "ყველა ბრენდი",
): Option[] {
  const allOptions = useMemo(
    () => allBrands.map((brand) => ({ value: String(brand.id), label: brand.name })),
    [allBrands],
  );
  const [loaded, setLoaded] = useState<{ categoryId: string; options: Option[] } | null>(null);

  useEffect(() => {
    if (!categoryId) return;
    let cancelled = false;
    listProductBrands(Number(categoryId), { includeDescendants: true })
      .then((brands) => {
        if (!cancelled) {
          setLoaded({ categoryId, options: brands.map((brand) => ({ value: String(brand.id), label: brand.name })) });
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded({ categoryId, options: allOptions });
      });
    return () => {
      cancelled = true;
    };
  }, [categoryId, allOptions]);

  let scoped: Option[];
  if (!categoryId) {
    scoped = allOptions;
  } else if (loaded && loaded.categoryId === categoryId) {
    scoped = loaded.options;
    if (selectedBrandId && !scoped.some((option) => option.value === selectedBrandId)) {
      const selected = allOptions.find((option) => option.value === selectedBrandId);
      if (selected) scoped = [...scoped, selected];
    }
  } else {
    // Still loading — keep the current pick visible.
    scoped = allOptions.filter((option) => option.value === selectedBrandId);
  }

  return [{ value: "", label: allLabel }, ...scoped];
}
