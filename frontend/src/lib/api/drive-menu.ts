import { apiClient } from "./client";
import type { components } from "./generated/schema";

// The Drive café's menu (backend drive-menu module).
type Schemas = components["schemas"];
export type DriveMenuItem = Schemas["DriveMenuItem"];
export type DriveMenuItemInput = Schemas["CreateDriveMenuItemInput"];

export async function listDriveMenuItems(): Promise<DriveMenuItem[]> {
  const { data } = await apiClient.get<{ items: DriveMenuItem[] }>("/drive-menu");
  return data.items;
}

export async function createDriveMenuItem(input: DriveMenuItemInput): Promise<DriveMenuItem> {
  const { data } = await apiClient.post<{ item: DriveMenuItem }>("/drive-menu", input);
  return data.item;
}

export async function updateDriveMenuItem(id: number, input: Partial<DriveMenuItemInput>): Promise<DriveMenuItem> {
  const { data } = await apiClient.patch<{ item: DriveMenuItem }>(`/drive-menu/${id}`, input);
  return data.item;
}

export async function uploadDriveMenuItemImage(id: number, file: File): Promise<DriveMenuItem> {
  const formData = new FormData();
  formData.append("image", file);
  const { data } = await apiClient.post<{ item: DriveMenuItem }>(`/drive-menu/${id}/image`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.item;
}

export async function removeDriveMenuItemImage(id: number): Promise<DriveMenuItem> {
  const { data } = await apiClient.delete<{ item: DriveMenuItem }>(`/drive-menu/${id}/image`);
  return data.item;
}

export async function reorderDriveMenuItems(ids: number[]): Promise<DriveMenuItem[]> {
  const { data } = await apiClient.put<{ items: DriveMenuItem[] }>("/drive-menu/order", { ids });
  return data.items;
}

export async function deleteDriveMenuItem(id: number): Promise<void> {
  await apiClient.delete(`/drive-menu/${id}`);
}
