import { getLocale } from "next-intl/server";
import { Header } from "@/components/shared/Header";
import { toHeaderCategories } from "@/lib/api/categories";
import {
  getCategoriesFromServer,
  getCollectionHeaderLinkFromServer,
  getCompanyInfoFromServer,
  getCurrentUserFromServer,
  getGarageContextFromServer,
  getGuestFeatureStatusFromServer,
  getMyCartCountFromServer,
  getMyCompareCountFromServer,
  getMyWishlistCountFromServer,
} from "@/lib/api/server";

// The storefront header with all of its server data (signed-in user, cart /
// wishlist / compare counts, categories, garage, header promo). Shared by
// the (guest) layout and pages rendered outside it — [locale]/not-found.tsx
// used to render a bare <Header companyInfo/> that showed every visitor as
// signed out (and, via Header's setKnownAuthState, told the client so too).
// Every fetcher is React-cache()'d, so the (guest) layout reading the same
// user/garage/company info again costs nothing.
export async function SiteHeader() {
  const [
    locale,
    user,
    categories,
    companyInfo,
    cartCount,
    wishlistCount,
    compareCount,
    guestFeatureStatus,
    garage,
    headerCollection,
  ] = await Promise.all([
    getLocale(),
    getCurrentUserFromServer(),
    getCategoriesFromServer(),
    getCompanyInfoFromServer(),
    getMyCartCountFromServer(),
    getMyWishlistCountFromServer(),
    getMyCompareCountFromServer(),
    getGuestFeatureStatusFromServer(),
    getGarageContextFromServer(),
    getCollectionHeaderLinkFromServer(),
  ]);
  const typedLocale = locale as "ka" | "en" | "ru";

  return (
    <Header
      user={user}
      categories={toHeaderCategories(categories, typedLocale)}
      companyInfo={companyInfo}
      cartCount={cartCount}
      wishlistCount={wishlistCount}
      compareCount={compareCount}
      guestFeatureStatus={guestFeatureStatus}
      promoLink={
        headerCollection
          ? {
              href: `/collections/${headerCollection.slug}`,
              label: headerCollection.name[typedLocale],
              color: headerCollection.color,
            }
          : null
      }
      garage={{
        isGuest: garage.isGuest,
        vehicles: garage.vehicles,
        activeVehicleCatalogId: garage.activeVehicle?.vehicleCatalog.id ?? null,
      }}
    />
  );
}
