"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Select } from "@/components/shared/Select";
import { createTowTruckRequest } from "@/lib/api/callback-requests";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import { HoneypotField, readHoneypot } from "@/components/shared/HoneypotField";

const inputClassName =
  "w-full rounded-lg border border-border bg-background py-3 pr-4 pl-11 text-sm outline-none transition-colors focus:border-primary";
const plainInputClassName = inputClassName.replace("pl-11", "pl-4");

function PinIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" strokeLinejoin="round" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={2}>
      <path
        d="M5 4h3.5l1.7 4.3-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L20 15.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type Coordinates = { lat: number; lng: number };

// The /tow-truck call-out form: contact, vehicle type, route (the start can
// be the customer's shared current location), comment. Lands in the admin's
// requests inbox ("ევაკუატორი — from → to", with a map link when the
// location was shared); staff call back.
export function TowTruckForm({ vehicleTypes }: { vehicleTypes: { id: number; name: string }[] }) {
  const t = useTranslations("TowTruck");
  const tSelect = useTranslations("Common.select");
  const tErrors = useTranslations("ApiErrors");
  const typeSelectId = useId();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicleCategoryId, setVehicleCategoryId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  function shareLocation() {
    if (!("geolocation" in navigator)) {
      toast.error(t("locationUnsupported"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        if (!from.trim()) setFrom(t("myLocation"));
        setLocating(false);
      },
      () => {
        toast.error(t("locationDenied"));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2 || phone.trim().length < 9) {
      toast.error(t("validationContact"));
      return;
    }
    if (!vehicleCategoryId) {
      toast.error(t("validationType"));
      return;
    }
    if (from.trim().length < 2 || to.trim().length < 2) {
      toast.error(t("validationRoute"));
      return;
    }
    setSending(true);
    try {
      await createTowTruckRequest({
        website: readHoneypot(event),
        from: from.trim(),
        to: to.trim(),
        vehicleCategoryId: Number(vehicleCategoryId),
        name: name.trim(),
        phone: phone.trim(),
        location: location ?? undefined,
        note: note.trim() || undefined,
      });
      setSent(true);
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("sendError")));
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col items-start gap-4" role="status">
        <p className="text-base font-semibold">{t("sentTitle")}</p>
        <p className="text-sm text-muted-foreground">{t("sentText")}</p>
        <button
          type="button"
          onClick={() => {
            setSent(false);
            setFrom("");
            setTo("");
            setNote("");
            setLocation(null);
          }}
          className="rounded-full border border-border px-5 py-2 text-sm font-semibold transition-colors hover:border-primary"
        >
          {t("sendAnother")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
      <HoneypotField />
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("namePlaceholder")}
          aria-label={t("namePlaceholder")}
          autoComplete="name"
          maxLength={100}
          className={plainInputClassName}
        />
        <div className="relative">
          <PhoneIcon />
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder={t("phonePlaceholder")}
            aria-label={t("phonePlaceholder")}
            type="tel"
            autoComplete="tel"
            className={inputClassName}
          />
        </div>
      </div>
      <Select
        id={typeSelectId}
        ariaLabel={t("typePlaceholder")}
        options={vehicleTypes.map((type) => ({ value: String(type.id), label: type.name }))}
        value={vehicleCategoryId}
        onChange={setVehicleCategoryId}
        placeholder={t("typePlaceholder")}
        emptyLabel={tSelect("empty")}
      />
      <div className="relative">
        <PinIcon />
        <input
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          placeholder={t("fromPlaceholder")}
          aria-label={t("fromPlaceholder")}
          maxLength={300}
          className={inputClassName}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={shareLocation}
          disabled={locating}
          className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold transition-colors hover:border-primary disabled:opacity-60"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="3.5" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" strokeLinecap="round" />
          </svg>
          {locating ? t("locating") : location ? t("locationUpdate") : t("shareLocation")}
        </button>
        {location && (
          <span className="inline-flex items-center gap-2 text-sm text-success" role="status">
            {t("locationShared")}
            <a
              href={`https://www.google.com/maps?q=${location.lat},${location.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-text underline"
            >
              {t("viewOnMap")}
            </a>
            <button
              type="button"
              onClick={() => setLocation(null)}
              aria-label={t("locationRemove")}
              className="text-muted-foreground hover:text-foreground"
            >
              ×
            </button>
          </span>
        )}
      </div>
      <div className="relative">
        <PinIcon />
        <input
          value={to}
          onChange={(event) => setTo(event.target.value)}
          placeholder={t("toPlaceholder")}
          aria-label={t("toPlaceholder")}
          maxLength={300}
          className={inputClassName}
        />
      </div>
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={t("notePlaceholder")}
        aria-label={t("notePlaceholder")}
        rows={3}
        maxLength={1000}
        className={plainInputClassName}
      />

      <button
        type="submit"
        disabled={sending}
        className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        {sending ? t("sending") : t("submit")}
        {!sending && (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </form>
  );
}
