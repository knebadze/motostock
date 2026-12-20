"use client";

import { useEffect, useState } from "react";
import { listVehicleCatalogOptions, type VehicleCatalogOption } from "@/lib/api/vehicle-catalog";

// The type → brand → model → year picker list (with each entry's category,
// i.e. its vehicle type), fetched once per page load and
// shared by every picker that opens (header panel, garage page, search
// page) — nothing embeds the ~3,500-entry catalog in the page itself.
let pending: Promise<VehicleCatalogOption[]> | null = null;

export function useVehicleSearchOptions(enabled: boolean) {
  const [options, setOptions] = useState<VehicleCatalogOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled || options) return;
    let cancelled = false;
    pending ??= listVehicleCatalogOptions().catch((error) => {
      pending = null;
      throw error;
    });
    pending
      .then((loaded) => {
        if (!cancelled) setOptions(loaded);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, options]);

  return { options, failed };
}
