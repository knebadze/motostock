import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { fetchFromServer, fetchPublicCacheable, withPublicFallback } from "./core";
import type { Settings, VinDecodeProvider } from "../settings";

// Site settings and feature flags read during SSR.

const SETTINGS_FALLBACK: Settings = {
  useCloudStorage: false,
  vinDecodeEnabled: false,
  vinDecodeProvider: "nhtsa",
  guestWishlistEnabled: false,
  guestCartEnabled: false,
  promoStackingEnabled: false,
  whatsappSupportPhoneNumber: null,
  adminNotificationEmail: null,
  deliveryTbilisiPrice: 0,
  deliveryTbilisiTime: "",
  deliveryRegionsPrice: 0,
  deliveryRegionsTime: "",
  deliveryExpressPrice: 0,
  deliveryExpressTime: "",
  returnPeriodDays: 14,
  checkoutCourierEnabled: true,
  checkoutPickupEnabled: true,
  paymentCardEnabled: true,
  paymentOnDeliveryEnabled: true,
  paymentInStoreEnabled: true,
  orderStockVerificationThreshold: 1,
  orderStockVerificationHours: 24,
  fraudVelocityOrderCount: 3,
  fraudVelocityWindowMinutes: 30,
  fraudNewAccountWindowHours: 24,
  fraudHighValueThreshold: 1000,
  fraudFailedLoginThreshold: 5,
  fraudFailedLoginWindowMinutes: 15,
  finaWebCustomerId: null,
  finaWebUserId: null,
  cartMaxQuantity: 99,
  compareMaxItems: 4,
  analyticsDefaultWindowDays: 30,
  dashboardDemandCandidateLimit: 10,
  dashboardRecentCancelledLimit: 10,
  dashboardRecentOrdersLimit: 8,
  dashboardLowStockLimit: 8,
  dashboardRecentActivityWindowDays: 30,
  lowStockThreshold: 3,
  searchResultCap: 500,
  salesSummaryLimit: 10,
  recommendationsDefaultLimit: 10,
  recommendationsCacheTtlMinutes: 5,
  recommendationOrderWeight: 2,
  recommendationWishlistWeight: 1,
  recommendationViewWeight: 0.5,
  recentlyViewedLimit: 10,
  sessionIdleTtlMinutes: 120,
  sessionAbsoluteTtlDays: 30,
  resetTokenTtlMinutes: 60,
  verificationTokenTtlHours: 24,
  guestIdCookieMaxAgeDays: 365,
  imageMaxDimensionPx: 1600,
  imageWebpQuality: 82,
  finaSyncIntervalMinutes: 15,
  finaOrderPushRetryIntervalMinutes: 10,
  homepageCacheTtlMinutes: 5,
  sentryEnabled: false,
};

export const getSettingsFromServer = cache(async (): Promise<Settings> => {
  return fetchFromServer<{ settings: Settings }, Settings>("/settings", {
    fallback: SETTINGS_FALLBACK,
    extract: (data) => data.settings,
    requireAuth: true,
  });
});

export const getVinDecodeStatusFromServer = cache(
  async (): Promise<{ enabled: boolean; provider: VinDecodeProvider }> => {
    return fetchFromServer<
      { enabled: boolean; provider: VinDecodeProvider },
      { enabled: boolean; provider: VinDecodeProvider }
    >("/settings/vin-decode-status", {
      fallback: { enabled: false, provider: "nhtsa" },
      extract: (data) => data,
    });
  },
);

export type GuestFeatureStatus = { guestWishlistEnabled: boolean; guestCartEnabled: boolean };

// Read by the guest layout on EVERY storefront page, and identical for every
// visitor — cached across requests for a minute (like the Sentry flag
// below) instead of a backend round trip per page view. An admin toggling a
// guest feature reaches the storefront within that minute.
const getCachedGuestFeatureStatus = unstable_cache(
  () =>
    fetchPublicCacheable<GuestFeatureStatus, GuestFeatureStatus>("/settings/guest-feature-status", {
      // Fails closed: if this lookup itself fails, WishlistButton/
      // AddToCartButton just fall back to always attempting their status
      // check rather than assuming a guest feature is on.
      fallback: { guestWishlistEnabled: false, guestCartEnabled: false },
      extract: (data) => data,
    }),
  ["guest-feature-status"],
  { revalidate: 60, tags: ["guest-feature-status"] },
);
export const getGuestFeatureStatusFromServer = cache(withPublicFallback(getCachedGuestFeatureStatus));

// The admin Sentry on/off toggle, for SentryFlagMeta's <meta> tag (the
// browser SDK reads it per event). Public endpoint; cached across requests
// for a minute — a toggle change reaches the storefront within that.
const getCachedMonitoringPublic = unstable_cache(
  () =>
    fetchPublicCacheable<{ sentryEnabled: boolean }, boolean>("/settings/monitoring-public", {
      fallback: false,
      extract: (data) => data.sentryEnabled,
    }),
  ["monitoring-public"],
  { revalidate: 60 },
);
export const getSentryEnabledFromServer = cache(withPublicFallback(getCachedMonitoringPublic));
