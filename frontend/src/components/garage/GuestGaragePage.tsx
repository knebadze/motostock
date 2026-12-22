"use client";

import { useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { resolveMediaUrl } from "@/lib/api/client";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { formatGarageVehicleLabel } from "@/lib/format";
import { GUEST_GARAGE_MAX } from "@/lib/guest-garage";
import { garageIcon } from "./GarageHeaderPanel";
import { VehicleSearchOrAdd, type VehiclePickMode } from "./VehicleSearchOrAdd";
import { useGarageActions } from "./useGarageActions";

// A guest's garage page (/garage): the cookie garage as cards (catalog
// photo — guests can't upload their own), select / remove, an inline add,
// and the "sign in to keep these" call to action. Signed-in customers use
// /account/garage instead (the route redirects them).
export function GuestGaragePage({
  vehicles,
  activeVehicleCatalogId,
}: {
  vehicles: GarageVehicle[];
  activeVehicleCatalogId: number | null;
}) {
  const t = useTranslations("GarageHub");
  const actions = useGarageActions(true);
  // Picker tab (null = closed); an empty garage opens on one-time search.
  const [pickerMode, setPickerMode] = useState<VehiclePickMode | null>(vehicles.length === 0 ? "search" : null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight">
          {t("title")}
          {vehicles.length > 0 && (
            <span className="flex size-9 items-center justify-center rounded-full bg-muted text-base font-bold">
              {vehicles.length}
            </span>
          )}
        </h1>
        <div className="flex flex-wrap gap-2">
          {vehicles.length < GUEST_GARAGE_MAX && (
            <button
              type="button"
              onClick={() => setPickerMode("add")}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              + {t("addVehicle")}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPickerMode("search")}
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-bold transition-colors hover:border-primary hover:text-primary-text"
          >
            {t("oneTimeSearch")}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-primary/10 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2">
          <span aria-hidden>ⓘ</span>
          {t("guestNotice")}
        </p>
        <div className="flex shrink-0 gap-2">
          <Link href="/login" className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary-hover">
            {t("login")}
          </Link>
          <Link href="/register" className="rounded-full border border-border bg-background px-4 py-2 font-semibold hover:border-primary">
            {t("register")}
          </Link>
        </div>
      </div>

      {pickerMode && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <VehicleSearchOrAdd
            key={pickerMode}
            initialMode={pickerMode}
            busy={busy}
            onAdd={async (vehicleCatalogId, year) => {
              setBusy(true);
              const ok = await actions.add(vehicleCatalogId, year);
              setBusy(false);
              if (ok) setPickerMode(null);
            }}
          />
        </div>
      )}

      {vehicles.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((vehicle) => {
            const isActive = vehicle.vehicleCatalog.id === activeVehicleCatalogId;
            const photo = resolveMediaUrl(vehicle.vehicleCatalog.imageUrl);
            return (
              <li
                key={vehicle.id}
                className={`overflow-hidden rounded-2xl border bg-card shadow-sm ${
                  isActive ? "border-primary ring-2 ring-primary/60" : "border-border"
                }`}
              >
                <div className="relative aspect-[4/3] bg-muted">
                  {photo ? (
                    <Image src={photo} alt="" fill sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw" className="object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground [&>svg]:size-12">
                      {garageIcon}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-lg font-bold">{formatGarageVehicleLabel(vehicle)}</p>
                    <button
                      type="button"
                      onClick={() => void actions.remove(vehicle)}
                      aria-label={`${t("remove")}: ${formatGarageVehicleLabel(vehicle)}`}
                      title={t("remove")}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                    >
                      🗑
                    </button>
                  </div>
                  {isActive ? (
                    <span className="flex items-center justify-center gap-1.5 rounded-xl bg-foreground px-3 py-2 text-sm font-bold text-background">
                      {t("selected")} ✓
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => actions.select(vehicle)}
                      className="rounded-xl border border-border px-3 py-2 text-sm font-bold transition-colors hover:border-primary hover:text-primary-text"
                    >
                      {t("select")}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
