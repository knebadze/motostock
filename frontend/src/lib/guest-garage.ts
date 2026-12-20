import { SELECTED_VEHICLE_COOKIE, persistSelectedVehicleCookie } from "@/lib/vehicle-selection";

// A signed-out visitor's garage: kept in a first-party cookie on this
// device, never in the database. Only ids + years ("[[12,2022],[57,2020]]"),
// so it stays tiny; the server resolves them to full catalog entries
// (getGarageContextFromServer) and can read it on every request, so pages
// render with the right vehicle straight away. On sign-in the vehicles are
// moved into the account's garage and the cookie is cleared
// (GuestGarageClaimer).
export const GUEST_GARAGE_COOKIE = "motostock_guest_garage";
export const GUEST_GARAGE_MAX = 5;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export type GuestGarageEntry = { vehicleCatalogId: number; year: number };

export function parseGuestGarage(raw: string | undefined | null): GuestGarageEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (!Array.isArray(parsed)) return [];
    const entries: GuestGarageEntry[] = [];
    for (const item of parsed) {
      if (!Array.isArray(item)) continue;
      const [vehicleCatalogId, year] = item as unknown[];
      if (Number.isInteger(vehicleCatalogId) && Number.isInteger(year) && (vehicleCatalogId as number) > 0) {
        entries.push({ vehicleCatalogId: vehicleCatalogId as number, year: year as number });
      }
    }
    return entries.slice(0, GUEST_GARAGE_MAX);
  } catch {
    return [];
  }
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

export function readGuestGarage(): GuestGarageEntry[] {
  return parseGuestGarage(readCookie(GUEST_GARAGE_COOKIE));
}

function writeGuestGarage(entries: GuestGarageEntry[]) {
  if (typeof document === "undefined") return;
  if (entries.length === 0) {
    document.cookie = `${GUEST_GARAGE_COOKIE}=; path=/; max-age=0; samesite=lax`;
    return;
  }
  const value = encodeURIComponent(JSON.stringify(entries.map((entry) => [entry.vehicleCatalogId, entry.year])));
  document.cookie = `${GUEST_GARAGE_COOKIE}=${value}; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax`;
}

export function clearGuestGarage() {
  writeGuestGarage([]);
}

// Adds a vehicle and makes it the active one. "duplicate" = already there
// (still made active), "full" = the GUEST_GARAGE_MAX cap is reached.
export function addGuestGarageVehicle(entry: GuestGarageEntry): "added" | "duplicate" | "full" {
  const entries = readGuestGarage();
  const exists = entries.some(
    (item) => item.vehicleCatalogId === entry.vehicleCatalogId && item.year === entry.year,
  );
  if (exists) {
    persistSelectedVehicleCookie(String(entry.vehicleCatalogId));
    return "duplicate";
  }
  if (entries.length >= GUEST_GARAGE_MAX) return "full";
  writeGuestGarage([...entries, entry]);
  persistSelectedVehicleCookie(String(entry.vehicleCatalogId));
  return "added";
}

export function removeGuestGarageVehicle(entry: GuestGarageEntry) {
  const remaining = readGuestGarage().filter(
    (item) => !(item.vehicleCatalogId === entry.vehicleCatalogId && item.year === entry.year),
  );
  writeGuestGarage(remaining);
  // The removed one was active → fall back to the first remaining (or none).
  if (readCookie(SELECTED_VEHICLE_COOKIE) === String(entry.vehicleCatalogId)) {
    persistSelectedVehicleCookie(remaining[0] ? String(remaining[0].vehicleCatalogId) : "");
  }
}
