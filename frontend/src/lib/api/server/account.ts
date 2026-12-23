import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { BackendUnavailableError, fetchFromServer, SESSION_COOKIE_NAME } from "./core";
import { GUEST_GARAGE_COOKIE, parseGuestGarage } from "@/lib/guest-garage";
import { SELECTED_VEHICLE_COOKIE } from "@/lib/vehicle-selection";
import type { VehicleCatalogEntry } from "../vehicle-catalog";
import type { User } from "../auth";
import type { Address } from "../addresses";
import type { GarageVehicle } from "../garage";
import type { WishlistItem } from "../wishlist";
import type { MyNewsletterStatus } from "../newsletter";
import type { CompareItem } from "../compare";
import type { Cart } from "../cart";
import type { Profile } from "../account-data";
import type { Order, OrderSummary } from "../orders";

// The signed-in customer's own data (profile, addresses, garage, wishlist, compare, cart, orders).

// One /users/me request per render, read two ways below.
const fetchCurrentUser = cache(async (): Promise<{ user: User | null; unavailable: boolean }> => {
  try {
    const user = await fetchFromServer<{ user: User }, User | null>("/users/me", {
      fallback: null,
      extract: (data) => data.user,
      requireSession: true,
      throwIfUnavailable: true,
    });
    return { user, unavailable: false };
  } catch (error) {
    if (error instanceof BackendUnavailableError) return { user: null, unavailable: true };
    throw error;
  }
});

// Layout/header use: a backend outage just shows the visitor as signed out.
export const getCurrentUserFromServer = cache(async (): Promise<User | null> => {
  return (await fetchCurrentUser()).user;
});

// For pages that REDIRECT to /login when there's no user (checkout, account):
// during a backend outage that redirect sent a signed-in customer to the
// login form for nothing — this throws instead, so the page shows the
// error boundary with "try again". A real 401 (expired session) is still null.
export const getCurrentUserOrThrowFromServer = cache(async (): Promise<User | null> => {
  const { user, unavailable } = await fetchCurrentUser();
  if (unavailable) throw new BackendUnavailableError("/users/me");
  return user;
});

// Backs the account-page newsletter toggle's initial render — "NOT_SUBSCRIBED"
// fallback matches what the endpoint itself returns for an account whose
// email has no NewsletterSubscriber row (see newsletter.service.ts's
// getMyStatus), so a fetch failure degrades to the same state as "never
// subscribed" rather than a distinct error state.
export const getMyNewsletterStatusFromServer = cache(async (): Promise<MyNewsletterStatus> => {
  return fetchFromServer<{ status: MyNewsletterStatus }, MyNewsletterStatus>("/newsletter/my-status", {
    fallback: "NOT_SUBSCRIBED",
    extract: (data) => data.status,
    requireAuth: true,
  });
});

export const getOAuthStatusFromServer = cache(async (): Promise<{ google: boolean; facebook: boolean }> => {
  // Public endpoint (the login/register pages read this for every guest) —
  // lets OAuthButtons hide a provider's button instead of showing one
  // that's guaranteed to fail. Fails closed: a failed fetch hides both
  // buttons rather than risk showing a broken one.
  return fetchFromServer<{ google: boolean; facebook: boolean }, { google: boolean; facebook: boolean }>(
    "/auth/oauth-status",
    { fallback: { google: false, facebook: false }, extract: (data) => data },
  );
});

export const getMyAddressesFromServer = cache(async (): Promise<Address[]> => {
  return fetchFromServer<{ addresses: Address[] }, Address[]>("/users/me/addresses", {
    fallback: [],
    extract: (data) => data.addresses,
    requireAuth: true,
    // Checkout: an outage must not look like "you have no saved addresses".
    throwIfUnavailable: true,
  });
});

const getAccountGarageFromServer = cache(async (): Promise<GarageVehicle[]> => {
  return fetchFromServer<{ items: GarageVehicle[] }, GarageVehicle[]>("/users/me/garage", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// A signed-out visitor's cookie garage (lib/guest-garage.ts) resolved to the
// same GarageVehicle shape the account garage has — negative ids (nothing
// in the database to point at), no VIN/photo — so every "my vehicle" UI
// (hero search, shop filter, fit badge) works for guests unchanged.
const getGuestGarageFromServer = cache(async (): Promise<GarageVehicle[]> => {
  const entries = parseGuestGarage((await cookies()).get(GUEST_GARAGE_COOKIE)?.value);
  if (entries.length === 0) return [];
  const catalog = await fetchFromServer<{ items: VehicleCatalogEntry[] }, VehicleCatalogEntry[]>(
    "/vehicle-catalog/public/by-ids",
    {
      params: { ids: [...new Set(entries.map((entry) => entry.vehicleCatalogId))].join(",") },
      fallback: [],
      extract: (data) => data.items,
    },
  );
  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  const epoch = new Date(0).toISOString();
  return entries.flatMap((entry, index) => {
    const vehicleCatalog = byId.get(entry.vehicleCatalogId);
    if (!vehicleCatalog) return [];
    return [
      {
        id: -(index + 1),
        year: entry.year,
        vin: null,
        imageUrl: null,
        isPrimary: index === 0,
        lastServiceAt: null,
        vehicleCatalog,
        createdAt: epoch,
        updatedAt: epoch,
      },
    ];
  });
});

// The visitor's garage: the account's when signed in, otherwise this
// device's cookie garage.
export const getMyGarageFromServer = cache(async (): Promise<GarageVehicle[]> => {
  const hasSession = (await cookies()).has(SESSION_COOKIE_NAME);
  return hasSession ? getAccountGarageFromServer() : getGuestGarageFromServer();
});

export type GarageContext = {
  isGuest: boolean;
  vehicles: GarageVehicle[];
  // The vehicle the storefront narrows to: the one picked on this device
  // (SELECTED_VEHICLE_COOKIE) if it's in the garage, else the primary one,
  // else the first. null = empty garage.
  activeVehicle: GarageVehicle | null;
};

export const getGarageContextFromServer = cache(async (): Promise<GarageContext> => {
  const cookieStore = await cookies();
  const isGuest = !cookieStore.has(SESSION_COOKIE_NAME);
  const vehicles = await getMyGarageFromServer();
  const selectedId = Number(cookieStore.get(SELECTED_VEHICLE_COOKIE)?.value);
  const activeVehicle =
    vehicles.find((vehicle) => vehicle.vehicleCatalog.id === selectedId) ??
    vehicles.find((vehicle) => vehicle.isPrimary) ??
    vehicles[0] ??
    null;
  return { isGuest, vehicles, activeVehicle };
});

export const getMyWishlistFromServer = cache(async (): Promise<WishlistItem[]> => {
  return fetchFromServer<{ items: WishlistItem[] }, WishlistItem[]>("/users/me/wishlist", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Lightweight — just the header badge count, not the full wishlist with
// every nested product/vehicle detail. Same reasoning as
// getMyCartCountFromServer.
export const getMyWishlistCountFromServer = cache(async (): Promise<number> => {
  return fetchFromServer<{ count: number }, number>("/users/me/wishlist/count", {
    fallback: 0,
    extract: (data) => data.count,
    requireAuth: true,
  });
});

export const getMyCompareFromServer = cache(async (): Promise<CompareItem[]> => {
  return fetchFromServer<{ items: CompareItem[] }, CompareItem[]>("/users/me/compare", {
    fallback: [],
    extract: (data) => data.items,
    requireAuth: true,
  });
});

// Lightweight — just the header badge count, not the full comparison list
// with every nested product/vehicle detail. Same reasoning as
// getMyCartCountFromServer.
export const getMyCompareCountFromServer = cache(async (): Promise<number> => {
  return fetchFromServer<{ count: number }, number>("/users/me/compare/count", {
    fallback: 0,
    extract: (data) => data.count,
    requireAuth: true,
  });
});

const EMPTY_CART: Cart = { items: [], subtotal: 0, itemCount: 0 };

export const getMyCartFromServer = cache(async (): Promise<Cart> => {
  return fetchFromServer<Cart, Cart>("/users/me/cart", {
    fallback: EMPTY_CART,
    extract: (data) => data,
    requireAuth: true,
    // An outage used to render as an EMPTY cart (and bounce checkout back
    // to /cart) — now the page's error boundary with "try again".
    throwIfUnavailable: true,
  });
});

// Lightweight — just the header badge count, not the full cart with every
// nested product/vehicle detail. Safe to call on every page load (see
// (guest)/layout.tsx), unlike getMyCartFromServer.
export const getMyCartCountFromServer = cache(async (): Promise<number> => {
  return fetchFromServer<{ count: number }, number>("/users/me/cart/count", {
    fallback: 0,
    extract: (data) => data.count,
    requireAuth: true,
  });
});

export const getMyOrdersFromServer = cache(async (): Promise<OrderSummary[]> => {
  return fetchFromServer<{ orders: OrderSummary[] }, OrderSummary[]>("/orders/me", {
    fallback: [],
    extract: (data) => data.orders,
    requireAuth: true,
    throwIfUnavailable: true,
  });
});

export const getMyOrderFromServer = cache(async (id: number): Promise<Order | null> => {
  return fetchFromServer<{ order: Order }, Order | null>(`/orders/me/${id}`, {
    fallback: null,
    extract: (data) => data.order,
    requireAuth: true,
    // Outage → error boundary, not a 404 for an order that exists.
    throwIfUnavailable: true,
  });
});

// /account/profile — personal details, consent status, login methods.
export const getMyProfileFromServer = cache(async (): Promise<Profile | null> => {
  return fetchFromServer<{ profile: Profile }, Profile | null>("/users/me/profile", {
    fallback: null,
    extract: (data) => data.profile,
    requireSession: true,
  });
});
