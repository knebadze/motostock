"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { formatGarageVehicleLabel } from "@/lib/format";
import { VehicleSearchOrAdd, type VehiclePickMode } from "./VehicleSearchOrAdd";
import { useGarageActions } from "./useGarageActions";
import { BottomNavBadge, bottomNavTabClassName } from "@/components/shared/bottom-nav-tab";

export type HeaderGarage = {
  isGuest: boolean;
  vehicles: GarageVehicle[];
  // vehicleCatalog.id of the active vehicle (see getGarageContextFromServer).
  activeVehicleCatalogId: number | null;
};

export const garageIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-5 shrink-0"
    aria-hidden
  >
    <path d="M3 21V9l9-5 9 5v12" />
    <path d="M7 21v-9h10v9" />
    <path d="M7 15h10M7 18h10" />
  </svg>
);

// Header "ჩემი გარაჟი": a pill (icon-only below sm) opening a full-width
// panel — the garage's vehicles (pick the active one), an inline "add a
// vehicle", and links to the one-time search and the garage page. Guests
// get the same panel on their cookie garage, plus the "sign in to keep
// these" notice. variant "bottomNav" = the same panel as a MobileBottomNav
// tab (below lg), opening upward from the bar instead of down from the header.
export function GarageHeaderPanel({
  garage,
  variant = "header",
  label,
  onOpen,
}: {
  garage: HeaderGarage;
  variant?: "header" | "bottomNav";
  /** bottomNav only: the tab's caption under the icon. */
  label?: string;
  /** Called when the panel opens (the bottom nav closes its other panels). */
  onOpen?: () => void;
}) {
  const t = useTranslations("GarageHub");
  const actions = useGarageActions(garage.isGuest);
  const [open, setOpen] = useState(false);
  // Picker tab (null = closed); opens on one-time search for an empty garage.
  const [pickerMode, setPickerMode] = useState<VehiclePickMode | null>(null);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isBottomNav = variant === "bottomNav";
  const panelId = isBottomNav ? "garage-panel-mobile" : "garage-panel";
  const garageHref = garage.isGuest ? "/garage" : "/account/garage";
  const active = garage.vehicles.find((vehicle) => vehicle.vehicleCatalog.id === garage.activeVehicleCatalogId);

  // Outside click / Escape close it — clicks inside a picker's dropdown
  // (portaled to <body>, marked data-select-panel) don't count as outside.
  useEffect(() => {
    if (!open) return;
    function onMouseDown(event: MouseEvent) {
      const target = event.target as Element;
      if (containerRef.current?.contains(target) || target.closest("[data-select-panel]")) return;
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || document.querySelector("[data-select-panel]")) return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((current) => !current);
          setPickerMode(garage.vehicles.length === 0 ? "search" : null);
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t("title")}
        className={
          isBottomNav
            ? bottomNavTabClassName(open)
            : `flex h-9 shrink-0 items-center gap-2 rounded-full border px-2 text-sm font-semibold transition-colors sm:h-10 sm:px-3.5 ${
                open
                  ? "border-primary text-primary-text"
                  : "border-border text-foreground hover:border-primary hover:text-primary-text"
              }`
        }
      >
        {isBottomNav ? (
          <>
            <span className="relative [&>svg]:size-6">
              {garageIcon}
              {garage.vehicles.length > 0 && <BottomNavBadge count={garage.vehicles.length} />}
            </span>
            <span className="max-w-full truncate">{label}</span>
          </>
        ) : (
          <>
            {garageIcon}
            <span className="hidden max-w-40 truncate xl:inline">
              {active ? formatGarageVehicleLabel(active) : t("title")}
            </span>
            {garage.vehicles.length > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground xl:hidden">
                {garage.vehicles.length}
              </span>
            )}
          </>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          className={
            isBottomNav
              ? // Upward from the fixed bottom bar (its containing block).
                "absolute inset-x-0 bottom-full z-50 max-h-[calc(100dvh-4rem-var(--mobile-bottom-nav-height,0px))] overflow-y-auto overscroll-contain border-t border-border bg-background shadow-[0_-8px_24px_rgba(0,0,0,0.12)]"
              : "absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-8rem)] overflow-y-auto border-b border-border bg-background shadow-xl"
          }
        >
          <div className="mx-auto flex max-w-site flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-lg font-bold">
                <span className="text-primary-text">{garageIcon}</span>
                {t("title")}
                {garage.isGuest && garage.vehicles.length > 0 && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    {t("guestBadge")}
                  </span>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                <Link
                  href={garageHref}
                  onClick={() => setOpen(false)}
                  className="rounded-full border border-border px-3.5 py-1.5 transition-colors hover:border-primary hover:text-primary-text"
                >
                  {t("manage")} →
                </Link>
              </div>
            </div>

            {garage.vehicles.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {garage.vehicles.map((vehicle) => {
                  const isActive = vehicle.vehicleCatalog.id === garage.activeVehicleCatalogId;
                  return (
                    <li key={vehicle.id}>
                      <button
                        type="button"
                        onClick={() => {
                          actions.select(vehicle);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                          isActive
                            ? "border-primary bg-primary/15 font-semibold"
                            : "border-border hover:border-primary hover:bg-muted"
                        }`}
                      >
                        <span className={`text-base ${isActive ? "text-primary-text" : "text-transparent"}`} aria-hidden>
                          ✓
                        </span>
                        <span className="min-w-0 flex-1 truncate">{formatGarageVehicleLabel(vehicle)}</span>
                        {vehicle.isPrimary && !garage.isGuest && (
                          <span className="text-primary-text" title={t("primary")} aria-label={t("primary")}>
                            ★
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("empty")}</p>
            )}

            {pickerMode ? (
              <div className="rounded-2xl border border-border bg-muted/50 p-4">
                <VehicleSearchOrAdd
                  key={pickerMode}
                  initialMode={pickerMode}
                  busy={busy}
                  onSearch={() => setOpen(false)}
                  onAdd={async (vehicleCatalogId, year) => {
                    setBusy(true);
                    const ok = await actions.add(vehicleCatalogId, year);
                    setBusy(false);
                    if (ok) {
                      setPickerMode(null);
                      setOpen(false);
                    }
                  }}
                />
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPickerMode("search")}
                  className="inline-flex w-fit items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
                >
                  {t("oneTimeSearch")}
                </button>
                <button
                  type="button"
                  onClick={() => setPickerMode("add")}
                  className="inline-flex w-fit items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-bold transition-colors hover:border-primary hover:text-primary-text"
                >
                  + {t("addVehicle")}
                </button>
              </div>
            )}

            {garage.isGuest && (
              <div className="flex flex-col gap-3 rounded-xl bg-primary/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <p>{t("guestNotice")}</p>
                <div className="flex shrink-0 gap-2">
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="rounded-full bg-primary px-4 py-1.5 font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    {t("login")}
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setOpen(false)}
                    className="rounded-full border border-border bg-background px-4 py-1.5 font-semibold hover:border-primary"
                  >
                    {t("register")}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
