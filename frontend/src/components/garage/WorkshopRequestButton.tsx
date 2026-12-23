"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { useModalDiscardGuard } from "@/components/shared/useModalDiscardGuard";
import { createCallbackRequest } from "@/lib/api/callback-requests";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { formatGarageVehicleLabel } from "@/lib/format";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import { HoneypotField, readHoneypot } from "@/components/shared/HoneypotField";

const inputClassName =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

// "Book the workshop for this vehicle": a short call-me-back form whose
// request lands in the admin's requests inbox (same as a listing's callback
// request) titled "სახელოსნო — <vehicle>", so staff know the bike before
// they call.
export function WorkshopRequestButton({
  vehicle,
  defaultName = "",
  defaultPhone = "",
  className,
}: {
  vehicle: GarageVehicle;
  defaultName?: string;
  defaultPhone?: string;
  className?: string;
}) {
  const t = useTranslations("GarageHub");
  const tErrors = useTranslations("ApiErrors");
  const discardGuard = useModalDiscardGuard();
  const label = formatGarageVehicleLabel(vehicle);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2 || phone.trim().length < 9) {
      toast.error(t("workshopValidation"));
      return;
    }
    setSending(true);
    try {
      await createCallbackRequest({
        website: readHoneypot(event),
        workshopVehicle: { vehicleCatalogId: vehicle.vehicleCatalog.id, year: vehicle.year },
        name: name.trim(),
        phone: phone.trim(),
        note: note.trim() || undefined,
      });
      setSent(true);
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("workshopError")));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSent(false);
          setOpen(true);
        }}
        className={
          className ??
          "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
        }
      >
        🔧 {t("workshopButton")}
      </button>
      <Modal discardGuard={discardGuard} open={open} onClose={() => setOpen(false)} title={t("workshopTitle", { vehicle: label })} closeLabel={t("close")}>
        {sent ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm">{t("workshopSent")}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="self-end rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
            >
              {t("close")}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <HoneypotField />
            <p className="text-sm text-muted-foreground">{t("workshopIntro")}</p>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("workshopName")}
              <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className={inputClassName} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("workshopPhone")}
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                type="tel"
                autoComplete="tel"
                className={inputClassName}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("workshopNote")}
              <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={1000} className={inputClassName} />
            </label>
            <button
              type="submit"
              disabled={sending}
              className="self-end rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {t("workshopSubmit")}
            </button>
          </form>
        )}
      </Modal>
    </>
  );
}
