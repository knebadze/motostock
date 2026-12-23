import type { Metadata } from "next";
import { EMPTY_VEHICLE_SEARCH_DATA } from "@/lib/api/vehicle-catalog";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import {
  getCategoriesFromServer,
  getCurrentUserOrThrowFromServer,
  getLookupItemsFromServer,
  getMyAddressesFromServer,
  getMyCartFromServer,
  getMyGarageFromServer,
  getPublicBanksFromServer,
  getDeliveryInfoFromServer,
  getVehicleSearchOptionsFromServer,
} from "@/lib/api/server";
import { CheckoutManager } from "@/components/checkout/CheckoutManager";
import { getVehicleFitmentDisabledCategoryIds } from "@/lib/categories-tree";
import { noindexMetadata } from "@/lib/seo";

export const metadata: Metadata = noindexMetadata({ follow: false });

// Not under /account — checkout is a step in the shopping flow, not an
// account-settings page, so it keeps the conventional top-level /checkout
// URL. Unlike /wishlist and /cart, checkout always requires login (no
// guest mode — see orders.routes.ts), so this guards itself the same way
// (guest)/account/layout.tsx does for every account page.
export default async function CheckoutPage() {
  const locale = await getLocale();
  const user = await getCurrentUserOrThrowFromServer();
  if (!user) {
    redirect({ href: { pathname: "/login", query: { redirect: "/checkout" } }, locale });
    return null;
  }
  // Placing (and even previewing) an order needs a verified email — see
  // orders.service.ts's assertEmailVerified. Checked up front instead of
  // letting the shopper fill in the whole form only to hit a 403 at the end;
  // /verify-required sends them back here once verified.
  if (!user.emailVerified) {
    redirect({ href: { pathname: "/verify-required", query: { redirect: "/checkout" } }, locale });
    return null;
  }

  const [addresses, cart, cities, banks, categories] = await Promise.all([
    getMyAddressesFromServer(),
    getMyCartFromServer(),
    getLookupItemsFromServer("cities"),
    getPublicBanksFromServer(),
    getCategoriesFromServer(),
  ]);
  if (cart.items.length === 0) {
    redirect({ href: "/cart", locale });
    return null;
  }

  // Only fetched when the cart actually has vehicle-dependent products in it
  // — the compatibility-check widget has nothing to check against vehicle
  // listings, or products in a vehicle-independent category
  // (Category.vehicleFitmentEnabled off, e.g. helmets), which it skips.
  const vehicleFitmentDisabledCategoryIds = getVehicleFitmentDisabledCategoryIds(categories);
  const hasFitmentItems = cart.items.some(
    (item) =>
      item.productVariant != null &&
      !vehicleFitmentDisabledCategoryIds.has(item.productVariant.product.category.id),
  );
  const [vehicleCatalog, garageVehicles] = hasFitmentItems
    ? await Promise.all([getVehicleSearchOptionsFromServer(), getMyGarageFromServer()])
    : [EMPTY_VEHICLE_SEARCH_DATA, []];

  const [t, deliveryInfo] = await Promise.all([getTranslations("Checkout"), getDeliveryInfoFromServer()]);

  return (
    <div className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <CheckoutManager
        addresses={addresses}
        cities={cities}
        cart={cart}
        vehicleCatalog={vehicleCatalog}
        garageVehicles={garageVehicles}
        vehicleFitmentDisabledCategoryIds={[...vehicleFitmentDisabledCategoryIds]}
        banks={banks}
        deliveryInfo={deliveryInfo}
      />
    </div>
  );
}
