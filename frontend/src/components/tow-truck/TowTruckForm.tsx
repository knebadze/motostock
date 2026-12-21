"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Select } from "@/components/shared/Select";
import { createTowTruckRequest } from "@/lib/api/callback-requests";
import { resolveApiErrorMessage } from "@/lib/api-errors";

const inputClassName =
  "w-full rounded-lg border border-border bg-background py-3 pr-4 pl-11 text-sm outline-none transition-colors focus:border-primary";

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

// The /tow-truck "route" form: from, to, vehicle type, contact. Lands in the
// admin's requests inbox ("ევაკუატორი — from → to"); staff call back.
export function TowTruckForm({ vehicleTypes }: { vehicleTypes: { id: number; name: string }[] }) {
  const t = useTranslations("TowTruck");
  const tSelect = useTranslations("Common.select");
  const tErrors = useTranslations("ApiErrors");
  const typeSelectId = useId();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vehicleCategoryId, setVehicleCategoryId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (from.trim().length < 2 || to.trim().length < 2) {
      toast.error(t("validationRoute"));
      return;
    }
    if (!vehicleCategoryId) {
      toast.error(t("validationType"));
      return;
    }
    if (name.trim().length < 2 || phone.trim().length < 9) {
      toast.error(t("validationContact"));
      return;
    }
    setSending(true);
    try {
      await createTowTruckRequest({
        from: from.trim(),
        to: to.trim(),
        vehicleCategoryId: Number(vehicleCategoryId),
        name: name.trim(),
        phone: phone.trim(),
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
      <Select
        id={typeSelectId}
        ariaLabel={t("typePlaceholder")}
        options={vehicleTypes.map((type) => ({ value: String(type.id), label: type.name }))}
        value={vehicleCategoryId}
        onChange={setVehicleCategoryId}
        placeholder={t("typePlaceholder")}
        emptyLabel={tSelect("empty")}
      />
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t("namePlaceholder")}
        aria-label={t("namePlaceholder")}
        autoComplete="name"
        maxLength={100}
        className={inputClassName.replace("pl-11", "pl-4")}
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
