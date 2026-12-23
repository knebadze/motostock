import { ApiError } from "../../lib/ApiError.js";
import { isUniqueConstraintViolation } from "../../lib/prismaErrors.js";
import { productsRepository } from "../products/products.repository.js";
import { toCardResponse as toProductResponse } from "../products/products.service.js";
import { vehicleListingRepository } from "../vehicle-listing/vehicle-listing.repository.js";
import { toVehicleListingResponse } from "../vehicle-listing/vehicle-listing.service.js";
import { wishlistRepository, type WishlistOwner } from "./wishlist.repository.js";
import type { CreateWishlistItemInput } from "./wishlist.schema.js";
import type { WishlistItemType } from "../../generated/prisma/index.js";

// Items per wishlist — same reasoning as the cart's MAX_CART_LINES: a
// guest wishlist is just a cookie, so an uncapped one is a cheap way to
// fill the database.
const MAX_WISHLIST_ITEMS = 200;

async function assertWishlistHasRoom(owner: WishlistOwner) {
  if ((await wishlistRepository.countByOwner(owner)) >= MAX_WISHLIST_ITEMS) {
    throw new ApiError(400, `სურვილების სიაში მაქსიმუმ ${MAX_WISHLIST_ITEMS} ნივთი შეიძლება`, "WISHLIST_LIMIT");
  }
}

// The lean adminListInclude shape (see vehicle-listing.repository.ts and
// wishlist.repository.ts's wishlistItemInclude) — missing the 7
// VehicleCatalog spec-lookup relations (fuelType, transmissionType, ...)
// that toVehicleListingResponse's full parameter type expects, null-filled
// back in below exactly like vehicle-listing.service.ts's own admin-list
// branch already does, purely to satisfy that shape. VehicleListingCard.tsx
// (what a wishlisted vehicle listing actually renders as) never reads any
// of those 7 relations.
type WishlistVehicleListingRow = Omit<Parameters<typeof toVehicleListingResponse>[0], "vehicleCatalog"> & {
  vehicleCatalog: Omit<
    Parameters<typeof toVehicleListingResponse>[0]["vehicleCatalog"],
    | "fuelType"
    | "transmissionType"
    | "coolingType"
    | "finalDriveType"
    | "driveType"
    | "startType"
    | "powertrainType"
  >;
};

type WishlistItemRow = {
  id: number;
  itemType: WishlistItemType;
  product: Parameters<typeof toProductResponse>[0] | null;
  vehicleListing: WishlistVehicleListingRow | null;
  createdAt: Date;
};

// Exported for users.service.ts's admin "full detail" view to reuse
// (imported there as `toResponse as toWishlistItemResponse`).
export async function toResponse(row: WishlistItemRow) {
  return {
    id: row.id,
    itemType: row.itemType,
    product: row.product ? await toProductResponse(row.product) : null,
    vehicleListing: row.vehicleListing
      ? toVehicleListingResponse({
          ...row.vehicleListing,
          vehicleCatalog: {
            ...row.vehicleListing.vehicleCatalog,
            fuelType: null,
            transmissionType: null,
            coolingType: null,
            finalDriveType: null,
            driveType: null,
            startType: null,
            powertrainType: null,
          },
        })
      : null,
    createdAt: row.createdAt,
  };
}

function ownerMatches(row: { userId: number | null; guestId: string | null }, owner: WishlistOwner) {
  return "userId" in owner ? row.userId === owner.userId : row.guestId === owner.guestId;
}

export async function listMyWishlist(owner: WishlistOwner) {
  const rows = await wishlistRepository.findByOwner(owner);
  return Promise.all(rows.map(toResponse));
}

async function addProductToWishlist(owner: WishlistOwner, productId: number) {
  const product = await productsRepository.findById(productId);
  if (!product) {
    throw new ApiError(400, "მითითებული პროდუქტი არ არსებობს", "PRODUCT_NOT_FOUND");
  }

  const existing = await wishlistRepository.findByOwnerAndProduct(owner, productId);
  if (existing) {
    return toResponse((await wishlistRepository.findById(existing.id))!);
  }

  await assertWishlistHasRoom(owner);
  try {
    const row = await wishlistRepository.create({ ...owner, itemType: "PRODUCT", productId });
    return toResponse(row);
  } catch (err) {
    // Two simultaneous wishlist-button clicks for the same not-yet-listed
    // product can both pass the findByOwnerAndProduct check above before
    // either commits — this catches the resulting unique-constraint
    // collision and returns the row the other request just created,
    // instead of surfacing a raw 500 to whichever request loses the race.
    if (!isUniqueConstraintViolation(err, "productId")) throw err;
    const winner = await wishlistRepository.findByOwnerAndProduct(owner, productId);
    if (!winner) throw err;
    return toResponse((await wishlistRepository.findById(winner.id))!);
  }
}

async function addVehicleListingToWishlist(owner: WishlistOwner, vehicleListingId: number) {
  const listing = await vehicleListingRepository.findById(vehicleListingId);
  if (!listing) {
    throw new ApiError(400, "მითითებული განცხადება არ არსებობს", "VEHICLE_LISTING_NOT_FOUND");
  }

  const existing = await wishlistRepository.findByOwnerAndVehicleListing(owner, vehicleListingId);
  if (existing) {
    return toResponse((await wishlistRepository.findById(existing.id))!);
  }

  await assertWishlistHasRoom(owner);
  try {
    const row = await wishlistRepository.create({
      ...owner,
      itemType: "VEHICLE_LISTING",
      vehicleListingId,
    });
    return toResponse(row);
  } catch (err) {
    // Same double-click safety net as addProductToWishlist above.
    if (!isUniqueConstraintViolation(err, "vehicleListingId")) throw err;
    const winner = await wishlistRepository.findByOwnerAndVehicleListing(owner, vehicleListingId);
    if (!winner) throw err;
    return toResponse((await wishlistRepository.findById(winner.id))!);
  }
}

export async function addWishlistItem(owner: WishlistOwner, input: CreateWishlistItemInput) {
  if (input.itemType === "PRODUCT") {
    if (!input.productId) {
      throw new ApiError(400, "მითითებული უნდა იყოს productId", "MISSING_REQUIRED_FIELD");
    }
    return addProductToWishlist(owner, input.productId);
  }

  if (!input.vehicleListingId) {
    throw new ApiError(400, "მითითებული უნდა იყოს vehicleListingId", "MISSING_REQUIRED_FIELD");
  }
  return addVehicleListingToWishlist(owner, input.vehicleListingId);
}

export async function removeWishlistItem(owner: WishlistOwner, id: number) {
  const existing = await wishlistRepository.findById(id);
  if (!existing || !ownerMatches(existing, owner)) {
    throw new ApiError(404, "ჩანაწერი ვერ მოიძებნა", "WISHLIST_ITEM_NOT_FOUND");
  }

  await wishlistRepository.delete(id);
}

// For the header badge — a plain count, not the full item list.
export async function getWishlistCount(owner: WishlistOwner) {
  return { count: await wishlistRepository.countByOwner(owner) };
}

export async function getWishlistStatus(
  owner: WishlistOwner,
  productIds: number[],
  vehicleListingIds: number[],
) {
  const rows = await wishlistRepository.findStatus(owner, productIds, vehicleListingIds);
  return {
    items: rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      vehicleListingId: row.vehicleListingId,
    })),
  };
}

// Called right after login (see the 5 setAuthCookie call sites) when a
// guest wishlist cookie is present — folds those rows into the now-known
// account. A guest item that duplicates something the user already has
// (same product/vehicle listing) is just dropped instead of reassigned,
// since reassigning would collide with the user's own unique constraint.
// Each item is merged via its own atomic claim-then-insert (see
// wishlist.repository.ts's mergeGuestItem) so two concurrent logins on the
// same guest cookie can't crash on a row the other one already claimed.
export async function mergeGuestWishlistIntoUser(guestId: string, userId: number) {
  const guestItems = await wishlistRepository.findByGuestId(guestId);

  for (const item of guestItems) {
    await wishlistRepository.mergeGuestItem(item, guestId, userId);
  }
}
