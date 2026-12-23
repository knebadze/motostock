"use client";

import { useId, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Select } from "@/components/shared/Select";
import { DateInput } from "@/components/shared/DateInput";
import { PhotoAttachments } from "@/components/shared/PhotoAttachments";
import { createWorkshopBooking } from "@/lib/api/callback-requests";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import { toTbilisiDateOnly } from "@/lib/format";
import { HoneypotField, readHoneypot } from "@/components/shared/HoneypotField";

const inputClassName =
  "w-full rounded-lg border border-border bg-background px-4 py-3 text-sm outline-none transition-colors focus:border-primary";

// Half-hour slots for the wished time. Staff confirm the actual visit by
// phone, so this is a preference, not a reservation.
const TIME_SLOTS = Array.from({ length: 21 }, (_, index) => {
  const minutes = 9 * 60 + index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

type Option = { id: number; name: string };

// The workshop's online booking form (/service#booking — the header's
// "სერვისზე ჩაწერა" button opens it). Lands in the admin's requests inbox
// ("სახელოსნო — …"), the same place as the garage page's workshop request;
// staff call the customer to confirm the visit.
export function WorkshopBookingForm({ vehicleTypes, serviceTypes }: { vehicleTypes: Option[]; serviceTypes: Option[] }) {
  const t = useTranslations("Service");
  const tSelect = useTranslations("Common.select");
  const tErrors = useTranslations("ApiErrors");
  const locale = useLocale() as "ka" | "en" | "ru";
  const vehicleTypeId = useId();
  const serviceTypeId = useId();
  const timeId = useId();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicleCategoryId, setVehicleCategoryId] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const today = toTbilisiDateOnly(new Date().toISOString());

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2 || phone.trim().length < 9) {
      toast.error(t("bookingValidationContact"));
      return;
    }
    if (!serviceType && !note.trim()) {
      toast.error(t("bookingValidationService"));
      return;
    }
    setSending(true);
    try {
      await createWorkshopBooking({
        website: readHoneypot(event),
        name: name.trim(),
        phone: phone.trim(),
        vehicleCategoryId: vehicleCategoryId ? Number(vehicleCategoryId) : undefined,
        vehicleModel: vehicleModel.trim() || undefined,
        serviceTypeId: serviceType ? Number(serviceType) : undefined,
        preferredDate: date || undefined,
        preferredTime: time || undefined,
        note: note.trim() || undefined,
        images,
      });
      setSent(true);
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("bookingSendError")));
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col items-start gap-4" role="status">
        <span className="flex size-12 items-center justify-center rounded-full bg-green-500/15 text-success">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <p className="text-base font-semibold">{t("bookingSentTitle")}</p>
        <p className="text-sm text-muted-foreground">{t("bookingSentText")}</p>
        <button
          type="button"
          onClick={() => {
            setSent(false);
            setServiceType("");
            setDate("");
            setTime("");
            setNote("");
            setImages([]);
          }}
          className="rounded-full border border-border px-5 py-2 text-sm font-semibold transition-colors hover:border-primary"
        >
          {t("bookingSendAnother")}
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
          placeholder={t("bookingName")}
          aria-label={t("bookingName")}
          autoComplete="name"
          maxLength={100}
          className={inputClassName}
        />
        <input
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder={t("bookingPhone")}
          aria-label={t("bookingPhone")}
          type="tel"
          autoComplete="tel"
          className={inputClassName}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          id={vehicleTypeId}
          ariaLabel={t("bookingVehicleType")}
          options={vehicleTypes.map((type) => ({ value: String(type.id), label: type.name }))}
          value={vehicleCategoryId}
          onChange={setVehicleCategoryId}
          placeholder={t("bookingVehicleType")}
          emptyLabel={tSelect("empty")}
        />
        <input
          value={vehicleModel}
          onChange={(event) => setVehicleModel(event.target.value)}
          placeholder={t("bookingVehicleModel")}
          aria-label={t("bookingVehicleModel")}
          maxLength={120}
          className={inputClassName}
        />
      </div>
      <Select
        id={serviceTypeId}
        ariaLabel={t("bookingServiceType")}
        options={serviceTypes.map((type) => ({ value: String(type.id), label: type.name }))}
        value={serviceType}
        onChange={setServiceType}
        placeholder={t("bookingServiceType")}
        emptyLabel={tSelect("empty")}
        searchable={serviceTypes.length > 8}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <DateInput
          value={date}
          onChange={setDate}
          min={today}
          placeholder={t("bookingDate")}
          ariaLabel={t("bookingDate")}
          locale={locale}
        />
        <Select
          id={timeId}
          ariaLabel={t("bookingTime")}
          options={TIME_SLOTS.map((slot) => ({ value: slot, label: slot }))}
          value={time}
          onChange={setTime}
          placeholder={t("bookingTime")}
          emptyLabel={tSelect("empty")}
        />
      </div>
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={t("bookingNote")}
        aria-label={t("bookingNote")}
        rows={3}
        maxLength={1000}
        className={inputClassName}
      />
      <PhotoAttachments
        images={images}
        onChange={setImages}
        inputClassName={inputClassName}
        labels={{
          add: (count, max) => t("bookingAddPhoto", { count, max }),
          remove: (number) => t("bookingRemovePhoto", { number }),
          tooLarge: t("bookingImageTooLarge"),
        }}
      />

      <button
        type="submit"
        disabled={sending}
        className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        {sending ? t("bookingSending") : t("bookingSubmit")}
        {!sending && (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      <p className="text-xs text-muted-foreground">{t("bookingHint")}</p>
    </form>
  );
}
