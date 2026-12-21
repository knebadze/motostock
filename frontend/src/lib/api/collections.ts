import { apiClient } from "./client";
import type { components } from "./generated/schema";

// Response/input shapes below aliasing `Schemas[...]` are generated from the
// backend's OpenAPI document (npm run api:types → generated/schema.d.ts).
type Schemas = components["schemas"];

export type Collection = Schemas["Collection"];
export type PublicCollection = Schemas["PublicCollection"];
export type CollectionCard = Schemas["CollectionCard"];
export type CollectionHeaderLink = Schemas["CollectionHeaderLink"];
export type CollectionInput = Schemas["CreateCollectionInput"];
export type CollectionRulesInput = Schemas["CollectionRulesInput"];

export async function listCollections(): Promise<Collection[]> {
  const { data } = await apiClient.get<{ items: Collection[] }>("/collections");
  return data.items;
}

export async function createCollection(input: CollectionInput): Promise<Collection> {
  const { data } = await apiClient.post<{ item: Collection }>("/collections", input);
  return data.item;
}

export async function updateCollection(id: number, input: Partial<CollectionInput>): Promise<Collection> {
  const { data } = await apiClient.patch<{ item: Collection }>(`/collections/${id}`, input);
  return data.item;
}

export async function deleteCollection(id: number): Promise<void> {
  await apiClient.delete(`/collections/${id}`);
}

// How many (purchasable) products the given, not-yet-saved rules match.
export async function previewCollectionCount(rules: CollectionRulesInput): Promise<number> {
  const { data } = await apiClient.post<{ count: number }>("/collections/preview-count", rules);
  return data.count;
}

async function uploadImage(id: number, path: "image" | "mobile-image", file: File): Promise<Collection> {
  const formData = new FormData();
  formData.append("image", file);
  const { data } = await apiClient.post<{ item: Collection }>(`/collections/${id}/${path}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.item;
}

export const uploadCollectionImage = (id: number, file: File) => uploadImage(id, "image", file);
export const uploadCollectionMobileImage = (id: number, file: File) => uploadImage(id, "mobile-image", file);

export async function deleteCollectionMobileImage(id: number): Promise<Collection> {
  const { data } = await apiClient.delete<{ item: Collection }>(`/collections/${id}/mobile-image`);
  return data.item;
}
