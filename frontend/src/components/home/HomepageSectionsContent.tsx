import {
  getFeaturedProductsFromServer,
  getFeaturedVehicleListingsFromServer,
  getOnSaleProductsFromServer,
  getOnSaleVehicleListingsFromServer,
  getPopularForVehicleFromServer,
  getPopularProductsFromServer,
  getPopularVehicleListingsFromServer,
  getRecentlyViewedFromServer,
  getRecommendedForMeFromServer,
  getSeasonalProductsFromServer,
  getCompatibleProductsPageFromServer,
  type GarageContext,
  getPublicSpecialOffersFromServer,
  getCollectionCardsFromServer,
} from "@/lib/api/server";
import type { Category } from "@/lib/api/categories";
import type { HomepageSection } from "@/lib/api/homepage-sections";
import { ProductsCarouselSection } from "@/components/home/ProductsCarouselSection";
import { VehicleListingsCarouselSection } from "@/components/home/VehicleListingsCarouselSection";
import { MixedCarouselSection } from "@/components/home/MixedCarouselSection";
import { CategoriesSection } from "@/components/home/CategoriesSection";
import { GarageSection } from "@/components/garage/GarageSection";
import { SpecialOffersSection } from "@/components/home/SpecialOffersSection";
import { RecentlyViewedSection } from "@/components/home/RecentlyViewedSection";
import { NeedsSection } from "@/components/home/NeedsSection";

type Locale = "ka" | "en" | "ru";

// One below-the-fold homepage section — page.tsx wraps each in its own
// <Suspense> boundary, so every carousel streams in as soon as its own
// query (one or two backend calls) finishes. They used to be rendered
// together behind a single boundary, so the whole block waited for the
// slowest section (typically a personalized one).
export async function HomepageSectionContent({
  section,
  topLevelCategories,
  allCategories,
  categoryItemCounts,
  garage,
  localeKey,
}: {
  section: HomepageSection;
  topLevelCategories: Category[];
  // Every category (any depth) — for an admin-picked CATEGORIES list.
  allCategories: Category[];
  categoryItemCounts: Record<number, number>;
  garage: GarageContext;
  localeKey: Locale;
}) {
  const title = section.title[localeKey];
  switch (section.type) {
    case "DISCOUNTED_PRODUCTS":
      return (
        <ProductsCarouselSection title={title} products={await getOnSaleProductsFromServer(section.itemCount)} />
      );
    case "POPULAR_PRODUCTS":
      return (
        <ProductsCarouselSection title={title} products={await getPopularProductsFromServer(section.itemCount)} />
      );
    case "DISCOUNTED_VEHICLES":
      return (
        <VehicleListingsCarouselSection
          title={title}
          listings={await getOnSaleVehicleListingsFromServer(section.itemCount)}
        />
      );
    case "POPULAR_VEHICLES":
      return (
        <VehicleListingsCarouselSection
          title={title}
          listings={await getPopularVehicleListingsFromServer(section.itemCount)}
        />
      );
    case "DISCOUNTED_MIXED": {
      const [products, listings] = await Promise.all([
        getOnSaleProductsFromServer(section.productItemCount ?? 5),
        getOnSaleVehicleListingsFromServer(section.vehicleItemCount ?? 5),
      ]);
      return <MixedCarouselSection title={title} products={products} listings={listings} />;
    }
    case "POPULAR_MIXED": {
      const [products, listings] = await Promise.all([
        getPopularProductsFromServer(section.productItemCount ?? 5),
        getPopularVehicleListingsFromServer(section.vehicleItemCount ?? 5),
      ]);
      return <MixedCarouselSection title={title} products={products} listings={listings} />;
    }
    case "FEATURED_MIXED": {
      const [products, listings] = await Promise.all([
        getFeaturedProductsFromServer(section.productItemCount ?? 5),
        getFeaturedVehicleListingsFromServer(section.vehicleItemCount ?? 5),
      ]);
      return <MixedCarouselSection title={title} products={products} listings={listings} />;
    }
    case "CATEGORIES":
      return (
        <CategoriesSection
          title={title}
          categories={
            section.categoryIds.length > 0
              ? // Admin-picked (any depth), in the admin's order; a since-deleted
                // category just drops out.
                section.categoryIds
                  .map((id) => allCategories.find((category) => category.id === id))
                  .filter((category): category is Category => category != null)
              : topLevelCategories.slice(0, section.itemCount)
          }
          itemCounts={categoryItemCounts}
          locale={localeKey}
        />
      );
    // The "ჩემი გარაჟი" section — the visitor's garage (account or guest
    // cookie): the active vehicle's popular parts (falling back to its
    // newest compatible ones), or an "add your vehicle" banner when empty.
    case "POPULAR_FOR_VEHICLE": {
      const active = garage.activeVehicle;
      let products: Awaited<ReturnType<typeof getPopularForVehicleFromServer>> = [];
      if (active) {
        products = await getPopularForVehicleFromServer(String(active.vehicleCatalog.id), section.itemCount);
        if (products.length === 0) {
          products = (await getCompatibleProductsPageFromServer(active.vehicleCatalog.id, 1)).items.slice(
            0,
            section.itemCount,
          );
        }
      }
      return (
        <GarageSection
          isGuest={garage.isGuest}
          vehicles={garage.vehicles}
          activeVehicle={active}
          products={products}
        />
      );
    }
    case "RECOMMENDED_FOR_YOU":
      return (
        <ProductsCarouselSection title={title} products={await getRecommendedForMeFromServer(section.itemCount)} />
      );
    // Automatic by date: summer gear Apr–Sep, winter gear Oct–Mar (the
    // backend picks the season; empty -> the carousel renders nothing).
    case "SEASONAL_PRODUCTS":
      return (
        <ProductsCarouselSection title={title} products={await getSeasonalProductsFromServer(section.itemCount)} />
      );
    // Admin-made, time-limited promo banners (not products) — nothing
    // renders when no offer is live.
    case "SPECIAL_OFFERS":
      return (
        <SpecialOffersSection title={title} offers={await getPublicSpecialOffersFromServer(section.itemCount)} />
      );
    case "RECENTLY_VIEWED":
      return (
        <RecentlyViewedSection title={title} products={await getRecentlyViewedFromServer(section.itemCount)} />
      );
    case "NEEDS":
      return (
        <NeedsSection
          title={title}
          cards={await getCollectionCardsFromServer(section.collectionIds)}
          locale={localeKey}
        />
      );
  }
}
