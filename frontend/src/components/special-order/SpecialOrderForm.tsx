"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { createSpecialOrderRequest } from "@/lib/api/callback-requests";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import { PhotoAttachments } from "@/components/shared/PhotoAttachments";
import { HoneypotField, readHoneypot } from "@/components/shared/HoneypotField";

const inputClassName =
  "w-full rounded-lg border border-border bg-background px-4 py-3 text-sm outline-none transition-colors focus:border-primary";

// The /special-order request form: what the customer wants ordered in
// (a link or code and/or a description, optional photos) and how to reach
// them. Lands in the admin's requests inbox ("გამოწერა — …").
export function SpecialOrderForm() {
  const t = useTranslations("SpecialOrder");
  const tErrors = useTranslations("ApiErrors");
  const [productName, setProductName] = useState("");
  const [productLink, setProductLink] = useState("");
  const [vehicleBrand, setVehicleBrand] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleYear, setVehicleYear] = useState("");
  const [description, setDescription] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2 || phone.trim().length < 9) {
      toast.error(t("validationContact"));
      return;
    }
    // A link isn't required — a name or a description (with a photo) will do.
    if (!productName.trim() && !productLink.trim() && !description.trim()) {
      toast.error(t("validationWhat"));
      return;
    }
    if (vehicleYear.trim() && !/^\d{4}$/.test(vehicleYear.trim())) {
      toast.error(t("validationYear"));
      return;
    }
    setSending(true);
    try {
      await createSpecialOrderRequest({
        website: readHoneypot(event),
        productName: productName.trim() || undefined,
        productLink: productLink.trim() || undefined,
        vehicleBrand: vehicleBrand.trim() || undefined,
        vehicleModel: vehicleModel.trim() || undefined,
        vehicleYear: vehicleYear.trim() || undefined,
        description: description.trim() || undefined,
        name: name.trim(),
        phone: phone.trim(),
        images,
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
            setProductName("");
            setProductLink("");
            setVehicleBrand("");
            setVehicleModel("");
            setVehicleYear("");
            setDescription("");
            setImages([]);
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
          className={inputClassName}
        />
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
      <input
        value={productName}
        onChange={(event) => setProductName(event.target.value)}
        placeholder={t("productNamePlaceholder")}
        aria-label={t("productNamePlaceholder")}
        maxLength={200}
        className={inputClassName}
      />
      <input
        value={productLink}
        onChange={(event) => setProductLink(event.target.value)}
        placeholder={t("productLinkPlaceholder")}
        aria-label={t("productLinkPlaceholder")}
        maxLength={500}
        className={inputClassName}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-muted-foreground">{t("vehicleLabel")}</legend>
        {/* Phones: brand | model, year on its own row (one row left brand
            and model ~70px each on a 320px screen); sm+: one row. */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_5.5rem] sm:gap-3">
          <input
            value={vehicleBrand}
            onChange={(event) => setVehicleBrand(event.target.value)}
            placeholder={t("vehicleBrandPlaceholder")}
            aria-label={t("vehicleBrandPlaceholder")}
            maxLength={60}
            className={inputClassName}
          />
          <input
            value={vehicleModel}
            onChange={(event) => setVehicleModel(event.target.value)}
            placeholder={t("vehicleModelPlaceholder")}
            aria-label={t("vehicleModelPlaceholder")}
            maxLength={60}
            className={inputClassName}
          />
          <input
            value={vehicleYear}
            onChange={(event) => setVehicleYear(event.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder={t("vehicleYearPlaceholder")}
            aria-label={t("vehicleYearPlaceholder")}
            inputMode="numeric"
            className={`${inputClassName} col-span-2 sm:col-span-1`}
          />
        </div>
      </fieldset>

      <PhotoAttachments
        images={images}
        onChange={setImages}
        inputClassName={inputClassName}
        labels={{
          add: (count, max) => t("addPhoto", { count, max }),
          remove: (number) => t("removePhoto", { number }),
          tooLarge: t("imageTooLarge"),
        }}
      />

      <textarea
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={t("descriptionPlaceholder")}
        aria-label={t("descriptionPlaceholder")}
        rows={3}
        maxLength={2000}
        className={inputClassName}
      />
      <p className="text-xs text-muted-foreground">{t("formHint")}</p>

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
