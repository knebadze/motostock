import { apiClient } from "./client";
import type { components } from "./generated/schema";

type Schemas = components["schemas"];

export type GalleryImage = Schemas["GalleryImage"];
export type GalleryPage = Schemas["GalleryPage"];

export async function listGalleryImages(): Promise<GalleryImage[]> {
  const { data } = await apiClient.get<{ items: GalleryImage[] }>("/gallery-images");
  return data.items;
}

// Returns the full (all pages) list after the upload.
export async function uploadGalleryImages(page: GalleryPage, files: File[]): Promise<GalleryImage[]> {
  const formData = new FormData();
  for (const file of files) formData.append("images", file);
  const { data } = await apiClient.post<{ items: GalleryImage[] }>("/gallery-images", formData, {
    params: { page },
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.items;
}

export async function updateGalleryImage(
  id: number,
  input: { page?: GalleryPage; isActive?: boolean },
): Promise<GalleryImage> {
  const { data } = await apiClient.patch<{ item: GalleryImage }>(`/gallery-images/${id}`, input);
  return data.item;
}

export async function replaceGalleryImage(id: number, file: File): Promise<GalleryImage> {
  const formData = new FormData();
  formData.append("image", file);
  const { data } = await apiClient.post<{ item: GalleryImage }>(`/gallery-images/${id}/image`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.item;
}

export async function reorderGalleryImages(page: GalleryPage, ids: number[]): Promise<GalleryImage[]> {
  const { data } = await apiClient.put<{ items: GalleryImage[] }>("/gallery-images/order", { page, ids });
  return data.items;
}

export async function deleteGalleryImage(id: number): Promise<void> {
  await apiClient.delete(`/gallery-images/${id}`);
}
