import { apiClient } from "./client";
import type { components } from "./generated/schema";
import { VEHICLE_ROOT_CATEGORY_SLUG } from "@/lib/categories-tree";

// Response/input shapes below aliasing `Schemas[...]` are generated from the
// backend's OpenAPI document (npm run api:types → generated/schema.d.ts).
type Schemas = components["schemas"];

export type SpecialOffer = Schemas["SpecialOffer"];
export type SpecialOfferInput = Schemas["CreateSpecialOfferInput"];
export type SpecialOfferLinkType = SpecialOffer["linkType"];

// Where an offer's card leads — the same destinations (and URL shapes) as
// the hero slider's buttons (see HeroSlider.tsx's buildDiscountLink).
export function buildSpecialOfferHref(offer: SpecialOffer): string {
  switch (offer.linkType) {
    case "CUSTOM":
      return offer.customLink ?? "/";
    case "COLLECTION":
      return offer.link.collectionSlug ? `/collections/${offer.link.collectionSlug}` : "/shop";
    case "BULK_EVENT":
      return offer.link.bulkEventTargetType === "VEHICLE_LISTING"
        ? `/${VEHICLE_ROOT_CATEGORY_SLUG}?eventId=${offer.bulkDiscountEventId}`
        : `/shop?eventId=${offer.bulkDiscountEventId}`;
    case "PROMO_CODE": {
      const category = offer.link.promoCodeCategory;
      if (offer.link.promoCodeDomain === "VEHICLE") {
        return category ? `/${category.slug}` : `/${VEHICLE_ROOT_CATEGORY_SLUG}`;
      }
      return category ? `/shop?categoryId=${category.id}` : "/shop";
    }
    case "SALE": {
      const params = new URLSearchParams({ onSale: "true" });
      if (offer.categoryId != null) params.set("categoryId", String(offer.categoryId));
      if (offer.productBrandId != null) params.set("brandIds", String(offer.productBrandId));
      return `/shop?${params.toString()}`;
    }
  }
}

// Fire-and-forget click count. keepalive lets the request finish even
// though the click navigates away from the page right after.
export function trackSpecialOfferClick(id: number): void {
  try {
    void fetch(`${process.env.NEXT_PUBLIC_API_URL}/special-offers/${id}/click`, {
      method: "POST",
      keepalive: true,
      credentials: "include",
    }).catch(() => {});
  } catch {
    // Never let analytics break the navigation.
  }
}

export async function listSpecialOffers(): Promise<SpecialOffer[]> {
  const { data } = await apiClient.get<{ items: SpecialOffer[] }>("/special-offers");
  return data.items;
}

export async function createSpecialOffer(input: SpecialOfferInput): Promise<SpecialOffer> {
  const { data } = await apiClient.post<{ item: SpecialOffer }>("/special-offers", input);
  return data.item;
}

export async function updateSpecialOffer(id: number, input: Partial<SpecialOfferInput>): Promise<SpecialOffer> {
  const { data } = await apiClient.patch<{ item: SpecialOffer }>(`/special-offers/${id}`, input);
  return data.item;
}

export async function deleteSpecialOffer(id: number): Promise<void> {
  await apiClient.delete(`/special-offers/${id}`);
}

export async function reorderSpecialOffers(ids: number[]): Promise<SpecialOffer[]> {
  const { data } = await apiClient.put<{ items: SpecialOffer[] }>("/special-offers/order", { ids });
  return data.items;
}

async function uploadImage(id: number, path: "image" | "wide-image", file: File): Promise<SpecialOffer> {
  const formData = new FormData();
  formData.append("image", file);
  const { data } = await apiClient.post<{ item: SpecialOffer }>(`/special-offers/${id}/${path}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.item;
}

export const uploadSpecialOfferImage = (id: number, file: File) => uploadImage(id, "image", file);
export const uploadSpecialOfferWideImage = (id: number, file: File) => uploadImage(id, "wide-image", file);
