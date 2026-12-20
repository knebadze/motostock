"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { createGarageVehicle, deleteGarageVehicle, setPrimaryGarageVehicle } from "@/lib/api/garage";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { addGuestGarageVehicle, GUEST_GARAGE_MAX, removeGuestGarageVehicle } from "@/lib/guest-garage";
import { persistSelectedVehicleCookie } from "@/lib/vehicle-selection";
import { resolveApiErrorMessage } from "@/lib/api-errors";

// One set of garage actions for both kinds of visitor: a guest's go to the
// cookie (lib/guest-garage.ts), a signed-in customer's to the API. Every
// action ends with router.refresh(), so server-rendered parts (header
// panel, homepage garage section, compatible products) pick up the change.
export function useGarageActions(isGuest: boolean) {
  const t = useTranslations("GarageHub");
  const tErrors = useTranslations("ApiErrors");
  const router = useRouter();

  async function add(vehicleCatalogId: number, year: number): Promise<boolean> {
    if (isGuest) {
      const result = addGuestGarageVehicle({ vehicleCatalogId, year });
      if (result === "full") {
        toast.error(t("guestFull", { max: GUEST_GARAGE_MAX }));
        return false;
      }
      toast.success(result === "duplicate" ? t("alreadyInGarage") : t("added"));
      router.refresh();
      return true;
    }
    try {
      await createGarageVehicle({ vehicleCatalogId, year });
      persistSelectedVehicleCookie(String(vehicleCatalogId));
      toast.success(t("added"));
      router.refresh();
      return true;
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("saveError")));
      return false;
    }
  }

  function select(vehicle: GarageVehicle) {
    persistSelectedVehicleCookie(String(vehicle.vehicleCatalog.id));
    router.refresh();
  }

  async function remove(vehicle: GarageVehicle) {
    if (isGuest) {
      removeGuestGarageVehicle({ vehicleCatalogId: vehicle.vehicleCatalog.id, year: vehicle.year });
      router.refresh();
      return;
    }
    try {
      await deleteGarageVehicle(vehicle.id);
      router.refresh();
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("saveError")));
    }
  }

  async function makePrimary(vehicle: GarageVehicle) {
    if (isGuest) return;
    try {
      await setPrimaryGarageVehicle(vehicle.id);
      persistSelectedVehicleCookie(String(vehicle.vehicleCatalog.id));
      router.refresh();
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("saveError")));
    }
  }

  return { add, select, remove, makePrimary };
}
