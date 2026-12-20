"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { importGarageVehicles } from "@/lib/api/garage";
import { clearGuestGarage, readGuestGarage } from "@/lib/guest-garage";

// Rendered only for a signed-in visitor (guest layout). If this device
// still holds a guest garage cookie — vehicles added before signing in —
// hands them to the account (POST /users/me/garage/import skips duplicates
// and stale entries), clears the cookie and says how many were saved. The
// cookie is kept on failure, so the next page tries again.
export function GuestGarageClaimer() {
  const t = useTranslations("GarageHub");
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    const vehicles = readGuestGarage();
    if (vehicles.length === 0) return;
    started.current = true;
    importGarageVehicles(vehicles)
      .then(({ imported }) => {
        clearGuestGarage();
        if (imported > 0) toast.success(t("claimed", { count: imported }));
        router.refresh();
      })
      .catch(() => {
        started.current = false;
      });
  }, [router, t]);

  return null;
}
