import { apiClient } from "./client";
import type { components } from "./generated/schema";

// "Call me back" requests (backend callback-requests module).
export type CallbackRequest = components["schemas"]["CallbackRequest"];

export async function createCallbackRequest(input: {
  // Exactly one: a listing's "call me back", or a garage vehicle booked for
  // the workshop.
  vehicleListingId?: number;
  workshopVehicle?: { vehicleCatalogId: number; year: number };
  name: string;
  phone: string;
  // HoneypotField's value — "" for real visitors.
  website?: string;
  preferredTime?: string;
  note?: string;
}): Promise<void> {
  await apiClient.post("/callback-requests", input);
}

// The /special-order page's form (multipart — it carries up to 3 photos).
export async function createSpecialOrderRequest(input: {
  productName?: string;
  productLink?: string;
  vehicleBrand?: string;
  vehicleModel?: string;
  vehicleYear?: string;
  description?: string;
  name: string;
  phone: string;
  // HoneypotField's value — "" for real visitors.
  website?: string;
  images: File[];
}): Promise<void> {
  const form = new FormData();
  const optional = ["productName", "productLink", "vehicleBrand", "vehicleModel", "vehicleYear", "description"] as const;
  for (const key of optional) {
    const value = input[key];
    if (value) form.append(key, value);
  }
  form.append("name", input.name);
  form.append("phone", input.phone);
  if (input.website) form.append("website", input.website);
  for (const image of input.images) form.append("images", image);
  await apiClient.post("/callback-requests/special-order", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

// The workshop booking form (/service; the header's "სერვისზე ჩაწერა"
// opens it) — multipart, up to 3 photos.
export async function createWorkshopBooking(input: {
  name: string;
  phone: string;
  // HoneypotField's value — "" for real visitors.
  website?: string;
  vehicleCategoryId?: number;
  vehicleModel?: string;
  serviceTypeId?: number;
  preferredDate?: string;
  preferredTime?: string;
  note?: string;
  images: File[];
}): Promise<void> {
  const form = new FormData();
  form.append("name", input.name);
  form.append("phone", input.phone);
  if (input.website) form.append("website", input.website);
  if (input.vehicleCategoryId) form.append("vehicleCategoryId", String(input.vehicleCategoryId));
  if (input.vehicleModel) form.append("vehicleModel", input.vehicleModel);
  if (input.serviceTypeId) form.append("serviceTypeId", String(input.serviceTypeId));
  if (input.preferredDate) form.append("preferredDate", input.preferredDate);
  if (input.preferredTime) form.append("preferredTime", input.preferredTime);
  if (input.note) form.append("note", input.note);
  for (const image of input.images) form.append("images", image);
  await apiClient.post("/callback-requests/workshop-booking", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

// The /tow-truck page's form.
export async function createTowTruckRequest(input: {
  from: string;
  to: string;
  vehicleCategoryId: number;
  name: string;
  phone: string;
  // HoneypotField's value — "" for real visitors.
  website?: string;
  location?: { lat: number; lng: number };
  note?: string;
}): Promise<void> {
  await apiClient.post("/callback-requests/tow-truck", input);
}

export async function listCallbackRequests(status?: "OPEN" | "RESOLVED"): Promise<CallbackRequest[]> {
  const { data } = await apiClient.get<{ requests: CallbackRequest[] }>("/callback-requests", { params: { status } });
  return data.requests;
}

export type CallbackRequestKind = CallbackRequest["kind"];

// Resolved history, one page at a time (paged by the backend), optionally
// of one request type only.
export async function listResolvedCallbackRequests(
  page: number,
  kind?: CallbackRequestKind,
): Promise<{ items: CallbackRequest[]; total: number; page: number; pageSize: number }> {
  const { data } = await apiClient.get<{ requests: CallbackRequest[]; total: number; page: number; pageSize: number }>(
    "/callback-requests",
    { params: { status: "RESOLVED", page, kind } },
  );
  return { items: data.requests, total: data.total, page: data.page, pageSize: data.pageSize };
}

export async function countOpenCallbackRequests(): Promise<number> {
  const { data } = await apiClient.get<{ count: number }>("/callback-requests/open-count");
  return data.count;
}

// "I'm on it" — OPEN → IN_PROGRESS (stays in the active list).
export async function markCallbackRequestInProgress(id: number, adminNote?: string): Promise<CallbackRequest> {
  const { data } = await apiClient.patch<{ request: CallbackRequest }>(`/callback-requests/${id}/in-progress`, {
    adminNote: adminNote || undefined,
  });
  return data.request;
}

export async function resolveCallbackRequest(id: number, adminNote?: string): Promise<CallbackRequest> {
  const { data } = await apiClient.patch<{ request: CallbackRequest }>(`/callback-requests/${id}/resolve`, {
    adminNote: adminNote || undefined,
  });
  return data.request;
}

// wa.me needs the number as digits only, with the country code.
export function buildWhatsAppUrl(phone: string, text: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 9) digits = `995${digits}`; // local Georgian mobile
  if (digits.length < 10) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
