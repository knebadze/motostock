import { apiClient } from "./client";
import type { GarageVehicle } from "./vehicle-catalog";
import type { components } from "./generated/schema";

// Response/input shapes below aliasing `Schemas[...]` are generated from the
// backend's OpenAPI document (npm run api:types → generated/schema.d.ts).
type Schemas = components["schemas"];

export type { GarageVehicle } from "./vehicle-catalog";

export type GarageVehicleInput = Schemas["CreateGarageVehicleInput"];

export async function listMyGarage(): Promise<GarageVehicle[]> {
  const { data } = await apiClient.get<{ items: GarageVehicle[] }>("/users/me/garage");
  return data.items;
}

export async function createGarageVehicle(input: GarageVehicleInput): Promise<GarageVehicle> {
  const { data } = await apiClient.post<{ item: GarageVehicle }>("/users/me/garage", input);
  return data.item;
}

export async function updateGarageVehicle(
  id: number,
  input: GarageVehicleInput,
): Promise<GarageVehicle> {
  const { data } = await apiClient.patch<{ item: GarageVehicle }>(
    `/users/me/garage/${id}`,
    input,
  );
  return data.item;
}

export async function uploadGarageVehicleImage(id: number, file: File): Promise<GarageVehicle> {
  const formData = new FormData();
  formData.append("image", file);

  const { data } = await apiClient.post<{ item: GarageVehicle }>(
    `/users/me/garage/${id}/image`,
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  return data.item;
}

export async function deleteGarageVehicle(id: number): Promise<void> {
  await apiClient.delete(`/users/me/garage/${id}`);
}

// Admin-scoped variants (workshop screen — add/list a vehicle for any
// customer, walk-in or registered).
export async function listGarageForUser(userId: number): Promise<GarageVehicle[]> {
  const { data } = await apiClient.get<{ items: GarageVehicle[] }>(`/users/${userId}/garage`);
  return data.items;
}

export async function createGarageVehicleForUser(
  userId: number,
  input: GarageVehicleInput,
): Promise<GarageVehicle> {
  const { data } = await apiClient.post<{ item: GarageVehicle }>(
    `/users/${userId}/garage`,
    input,
  );
  return data.item;
}

// A guest's cookie garage handed over right after sign-in (GuestGarageClaimer).
export async function importGarageVehicles(
  vehicles: { vehicleCatalogId: number; year: number }[],
): Promise<{ imported: number; items: GarageVehicle[] }> {
  const { data } = await apiClient.post<{ imported: number; items: GarageVehicle[] }>("/users/me/garage/import", {
    vehicles,
  });
  return data;
}

export async function setPrimaryGarageVehicle(id: number): Promise<GarageVehicle[]> {
  const { data } = await apiClient.post<{ items: GarageVehicle[] }>(`/users/me/garage/${id}/primary`);
  return data.items;
}
