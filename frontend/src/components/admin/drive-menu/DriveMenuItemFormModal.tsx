"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { FieldError } from "@/components/shared/FieldError";
import { FormActions } from "@/components/shared/FormActions";
import { Toggle } from "@/components/shared/Toggle";
import { useFileUploadPreview } from "@/components/shared/useFileUploadPreview";
import {
  createDriveMenuItem,
  removeDriveMenuItemImage,
  updateDriveMenuItem,
  uploadDriveMenuItemImage,
  type DriveMenuItem,
} from "@/lib/api/drive-menu";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { uploadFailedMessage } from "@/lib/upload-error";

const NAME_MAX_LENGTH = 80;
const inputClassName =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

export function DriveMenuItemFormModal({
  open,
  onClose,
  onSaved,
  item,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  item: DriveMenuItem | null;
}) {
  const isEditing = item !== null;
  const [nameKa, setNameKa] = useState(item?.name.ka ?? "");
  const [nameEn, setNameEn] = useState(item?.name.en ?? "");
  const [nameRu, setNameRu] = useState(item?.name.ru ?? "");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [removeImage, setRemoveImage] = useState(false);
  const { file: imageFile, previewUrl, onChange: handleImageChange } = useFileUploadPreview(
    resolveMediaUrl(item?.imageUrl ?? null),
  );
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const priceNumber = Number(price.replace(",", "."));
    const nextErrors: Record<string, string> = {};
    if (!nameKa.trim()) nextErrors.nameKa = "სავალდებულო ველი";
    if (!nameEn.trim()) nextErrors.nameEn = "სავალდებულო ველი";
    if (!nameRu.trim()) nextErrors.nameRu = "სავალდებულო ველი";
    if (!price.trim() || !Number.isFinite(priceNumber) || priceNumber <= 0) nextErrors.price = "მიუთითეთ დადებითი ფასი";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error("გთხოვთ შეასწოროთ ველები");
      return;
    }

    setLoading(true);
    try {
      const input = {
        name: { ka: nameKa.trim(), en: nameEn.trim(), ru: nameRu.trim() },
        price: Math.round(priceNumber * 100) / 100,
        isActive,
      };
      const saved = isEditing ? await updateDriveMenuItem(item.id, input) : await createDriveMenuItem(input);

      try {
        if (imageFile) await uploadDriveMenuItemImage(saved.id, imageFile);
        else if (removeImage && item?.imageUrl) await removeDriveMenuItemImage(saved.id);
      } catch (error) {
        toast.error(uploadFailedMessage("პოზიცია შენახულია, მაგრამ სურათის შენახვა ვერ მოხერხდა", error));
        onSaved();
        onClose();
        return;
      }

      toast.success(isEditing ? "პოზიცია განახლდა" : "პოზიცია დაემატა");
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "შენახვა ვერ მოხერხდა");
    } finally {
      setLoading(false);
    }
  }

  const nameFields = [
    { id: "drive-name-ka", label: "დასახელება (ქართულად) *", value: nameKa, set: setNameKa, error: errors.nameKa },
    { id: "drive-name-en", label: "დასახელება (ინგლისურად) *", value: nameEn, set: setNameEn, error: errors.nameEn },
    { id: "drive-name-ru", label: "დასახელება (რუსულად) *", value: nameRu, set: setNameRu, error: errors.nameRu },
  ];
  const showPreview = previewUrl && !(removeImage && !imageFile);

  return (
    <Modal open={open} onClose={onClose} title={isEditing ? "პოზიციის რედაქტირება" : "ახალი პოზიცია"} size="xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {nameFields.map((field) => (
            <div key={field.id} className="flex flex-col gap-1.5">
              <label htmlFor={field.id} className="text-sm font-medium">
                {field.label}
              </label>
              <input
                id={field.id}
                value={field.value}
                maxLength={NAME_MAX_LENGTH}
                onChange={(event) => field.set(event.target.value)}
                className={inputClassName}
              />
              <FieldError message={field.error} />
            </div>
          ))}
        </div>

        <div className="flex max-w-xs flex-col gap-1.5">
          <label htmlFor="drive-price" className="text-sm font-medium">
            ფასი (₾) *
          </label>
          <input
            id="drive-price"
            value={price}
            inputMode="decimal"
            onChange={(event) => setPrice(event.target.value)}
            className={inputClassName}
          />
          <FieldError message={errors.price} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="drive-image" className="text-sm font-medium">
            სურათი
          </label>
          <p className="text-xs text-muted-foreground">
            რეკომენდებული: კვადრატული, გამჭვირვალე ან თეთრი ფონით, 600×600px, მაქს. 5MB (jpg/png/webp).
          </p>
          {showPreview && (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="" className="size-24 rounded-lg border border-border object-cover" />
              {item?.imageUrl && !imageFile && (
                <button
                  type="button"
                  onClick={() => setRemoveImage(true)}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-destructive hover:bg-red-500/10"
                >
                  სურათის წაშლა
                </button>
              )}
            </div>
          )}
          <input
            id="drive-image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              setRemoveImage(false);
              handleImageChange(event);
            }}
            className="text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border"
          />
        </div>

        <label className="flex items-center gap-3 text-sm font-medium">
          <Toggle checked={isActive} onChange={setIsActive} />
          ჩანს საიტზე
        </label>

        <FormActions onCancel={onClose} loading={loading} />
      </form>
    </Modal>
  );
}
