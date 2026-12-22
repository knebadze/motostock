"use client";

import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { createSpecialOrderRequest } from "@/lib/api/callback-requests";
import { resolveApiErrorMessage } from "@/lib/api-errors";

const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const inputClassName =
  "w-full rounded-lg border border-border bg-background px-4 py-3 text-sm outline-none transition-colors focus:border-primary";

// The /special-order request form: what the customer wants ordered in
// (a link or code and/or a description, optional photos) and how to reach
// them. Lands in the admin's requests inbox ("გამოწერა — …").
export function SpecialOrderForm() {
  const t = useTranslations("SpecialOrder");
  const tErrors = useTranslations("ApiErrors");
  const fileInputId = useId();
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

  // Object URLs for the thumbnails, released when the selection changes.
  const previews = useMemo(() => images.map((image) => URL.createObjectURL(image)), [images]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  function addImages(files: FileList | null) {
    if (!files) return;
    const picked = [...files].filter((file) => file.type.startsWith("image/"));
    if (picked.some((file) => file.size > MAX_IMAGE_BYTES)) toast.error(t("imageTooLarge"));
    const accepted = picked.filter((file) => file.size <= MAX_IMAGE_BYTES);
    setImages((current) => [...current, ...accepted].slice(0, MAX_IMAGES));
  }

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
        <div className="grid grid-cols-[1fr_1fr_5.5rem] gap-2 sm:gap-3">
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
            className={inputClassName}
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label
          htmlFor={fileInputId}
          className={`${inputClassName} flex cursor-pointer items-center gap-3 text-muted-foreground hover:border-primary ${
            images.length >= MAX_IMAGES ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
            <path
              d="m21.4 11.6-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {t("addPhoto", { count: images.length, max: MAX_IMAGES })}
        </label>
        <input
          id={fileInputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          className="sr-only"
          onChange={(event) => {
            addImages(event.target.files);
            event.target.value = "";
          }}
        />
        {previews.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {previews.map((url, index) => (
              <li key={url} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL preview */}
                <img src={url} alt="" className="size-16 rounded-lg border border-border object-cover" />
                <button
                  type="button"
                  onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                  aria-label={t("removePhoto", { number: index + 1 })}
                  className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-foreground text-xs text-background"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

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
