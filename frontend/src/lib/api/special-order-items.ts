import { apiClient } from "./client";
import type { components } from "./generated/schema";

// Product types orderable via /special-order (backend special-order-items module).
type Schemas = components["schemas"];
export type SpecialOrderItem = Schemas["SpecialOrderItem"];
export type SpecialOrderItemInput = Schemas["CreateSpecialOrderItemInput"];

export async function listSpecialOrderItems(): Promise<SpecialOrderItem[]> {
  const { data } = await apiClient.get<{ items: SpecialOrderItem[] }>("/special-order-items");
  return data.items;
}

export async function createSpecialOrderItem(input: SpecialOrderItemInput): Promise<SpecialOrderItem> {
  const { data } = await apiClient.post<{ item: SpecialOrderItem }>("/special-order-items", input);
  return data.item;
}

export async function updateSpecialOrderItem(id: number, input: Partial<SpecialOrderItemInput>): Promise<SpecialOrderItem> {
  const { data } = await apiClient.patch<{ item: SpecialOrderItem }>(`/special-order-items/${id}`, input);
  return data.item;
}

export async function uploadSpecialOrderItemImage(id: number, file: File): Promise<SpecialOrderItem> {
  const formData = new FormData();
  formData.append("image", file);
  const { data } = await apiClient.post<{ item: SpecialOrderItem }>(`/special-order-items/${id}/image`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.item;
}

export async function removeSpecialOrderItemImage(id: number): Promise<SpecialOrderItem> {
  const { data } = await apiClient.delete<{ item: SpecialOrderItem }>(`/special-order-items/${id}/image`);
  return data.item;
}

export async function reorderSpecialOrderItems(ids: number[]): Promise<SpecialOrderItem[]> {
  const { data } = await apiClient.put<{ items: SpecialOrderItem[] }>("/special-order-items/order", { ids });
  return data.items;
}

export async function deleteSpecialOrderItem(id: number): Promise<void> {
  await apiClient.delete(`/special-order-items/${id}`);
}
