import {
  getCategoriesFromServer,
  getCollectionsFromServer,
  getSpecialOffersFromServer,
  getHeroSlidesFromServer,
  getHomepageSectionsFromServer,
  getProductBrandsFromServer,
} from "@/lib/api/server";
import { HeroSlidesTabs } from "@/components/admin/hero-slides/HeroSlidesTabs";

export default async function HeroSlidesPage() {
  const [slides, categories, productBrands, sections, collections, specialOffers] = await Promise.all([
    getHeroSlidesFromServer(),
    getCategoriesFromServer(),
    getProductBrandsFromServer(),
    getHomepageSectionsFromServer(),
    getCollectionsFromServer(),
    getSpecialOffersFromServer(),
  ]);

  return (
    <HeroSlidesTabs
      slides={slides}
      categories={categories}
      productBrands={productBrands}
      sections={sections}
      collections={collections}
      specialOffers={specialOffers}
    />
  );
}
