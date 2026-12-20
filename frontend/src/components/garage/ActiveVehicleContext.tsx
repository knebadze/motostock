"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";

// The visitor's active garage vehicle (getGarageContextFromServer), shared
// with every product card under the guest layout for the "✓ fits" badge.
export type ActiveVehicle = { vehicleCatalogId: number; label: string } | null;

const ActiveVehicleContext = createContext<ActiveVehicle>(null);

export function ActiveVehicleProvider({ value, children }: { value: ActiveVehicle; children: React.ReactNode }) {
  return <ActiveVehicleContext.Provider value={value}>{children}</ActiveVehicleContext.Provider>;
}

export function useActiveVehicle(): ActiveVehicle {
  return useContext(ActiveVehicleContext);
}

// --- "Does this product fit the active vehicle?" — batched -------------
// Every card on a page asks for itself; requests made within the same
// moment are merged into one GET /products/fits per vehicle (chunks of
// 100), and answers are kept for the rest of the page's life, so a grid of
// 24 cards — or a grid plus two carousels — costs one or two requests.
const BATCH_MS = 30;
const CHUNK = 100;
const answers = new Map<number, Map<number, boolean>>(); // vehicle → product → fits
const queued = new Map<number, Set<number>>();
const listeners = new Set<() => void>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function notify() {
  for (const listener of listeners) listener();
}

async function flush() {
  flushTimer = null;
  const batches = [...queued.entries()];
  queued.clear();
  for (const [vehicleId, productIds] of batches) {
    const ids = [...productIds];
    for (let start = 0; start < ids.length; start += CHUNK) {
      const chunk = ids.slice(start, start + CHUNK);
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/products/fits?vehicleCatalogId=${vehicleId}&ids=${chunk.join(",")}`,
          { credentials: "include" },
        );
        if (!response.ok) continue;
        const { productIds: fitting } = (await response.json()) as { productIds: number[] };
        const fits = new Set(fitting);
        const known = answers.get(vehicleId) ?? new Map<number, boolean>();
        for (const id of chunk) known.set(id, fits.has(id));
        answers.set(vehicleId, known);
      } catch {
        // No badge is a fine fallback.
      }
    }
  }
  notify();
}

function requestFit(vehicleId: number, productId: number) {
  if (answers.get(vehicleId)?.has(productId)) return;
  const set = queued.get(vehicleId) ?? new Set<number>();
  set.add(productId);
  queued.set(vehicleId, set);
  flushTimer ??= setTimeout(() => void flush(), BATCH_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// true = fits the active vehicle; false/undefined = no badge.
export function useFitsActiveVehicle(productId: number): boolean {
  const vehicle = useActiveVehicle();
  const vehicleId = vehicle?.vehicleCatalogId ?? null;
  useEffect(() => {
    if (vehicleId != null) requestFit(vehicleId, productId);
  }, [vehicleId, productId]);
  return useSyncExternalStore(
    subscribe,
    () => (vehicleId != null ? (answers.get(vehicleId)?.get(productId) ?? false) : false),
    () => false,
  );
}
