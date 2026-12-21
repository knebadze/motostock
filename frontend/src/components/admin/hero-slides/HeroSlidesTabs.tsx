"use client";

import { Tabs } from "@/components/shared/Tabs";
import type { HeroSlide } from "@/lib/api/hero-slides";
import type { HomepageSection } from "@/lib/api/homepage-sections";
import type { Category } from "@/lib/api/categories";
import type { ProductBrand } from "@/lib/api/product-brands";
import type { Collection } from "@/lib/api/collections";
import { HeroSlidesManager } from "./HeroSlidesManager";
import { HomepageSectionsManager } from "./HomepageSectionsManager";
import { SpecialOffersManager } from "./SpecialOffersManager";
import type { SpecialOffer } from "@/lib/api/special-offers";

export function HeroSlidesTabs({
  slides,
  categories,
  productBrands,
  sections,
  collections,
  specialOffers,
}: {
  slides: HeroSlide[];
  categories: Category[];
  productBrands: ProductBrand[];
  sections: HomepageSection[];
  collections: Collection[];
  specialOffers: SpecialOffer[];
}) {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">მთავარი გვერდის სერვისი</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        მთავარი გვერდის ვიზუალური კონტენტის მართვა — ზედა სლაიდერი და ქვემოთ გამოსაჩენი სექციები.
      </p>

      <div className="mt-6">
        <Tabs
          tabs={[
            {
              key: "hero",
              label: "მთავარი სლაიდერი",
              content: (
                <HeroSlidesManager
                  initialSlides={slides}
                  categories={categories}
                  productBrands={productBrands}
                  collections={collections}
                />
              ),
            },
            {
              key: "special-offers",
              label: "სპეციალური შეთავაზებები",
              content: (
                <SpecialOffersManager
                  initialOffers={specialOffers}
                  collections={collections}
                  categories={categories}
                  productBrands={productBrands}
                />
              ),
            },
            {
              key: "sections",
              label: "გვერდის სექციები",
              content: <HomepageSectionsManager initialSections={sections} categories={categories} collections={collections} />,
            },
          ]}
        />
      </div>
    </div>
  );
}
