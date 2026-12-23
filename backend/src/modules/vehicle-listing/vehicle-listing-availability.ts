// Whether a vehicle listing can be bought online right now. Stock alone is
// not enough: a showroom bike the staff marked RESERVED (held for a walk-in
// customer) or SOLD by hand can still have stockQuantity 1, and must not be
// sold a second time online. Only the system "AVAILABLE" status (a reserved
// lookup key — see lookups.service.ts's RESERVED_KEYS) is sellable; any
// other status an admin sets (RESERVED, SOLD, a custom one) takes the unit
// off online sale. Used by cart add/update (cart.service.ts), the checkout
// breakdown (orders.service.ts) and, as the same condition in SQL form,
// placeOrder's stock decrement (orders.repository.ts).
export const LISTING_AVAILABLE_STATUS_KEY = "AVAILABLE";

export function isVehicleListingPurchasable(listing: {
  isActive: boolean;
  stockQuantity: number;
  status: { key: string };
}): boolean {
  return listing.isActive && listing.stockQuantity > 0 && listing.status.key === LISTING_AVAILABLE_STATUS_KEY;
}
