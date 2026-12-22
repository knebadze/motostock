"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { FieldError } from "@/components/shared/FieldError";
import { FormActions } from "@/components/shared/FormActions";
import { Toggle } from "@/components/shared/Toggle";
import { useFileUploadPreview } from "@/components/shared/useFileUploadPreview";
import {
  createSpecialOrderItem,
  removeSpecialOrderItemImage,
  updateSpecialOrderItem,
  uploadSpecialOrderItemImage,
  type SpecialOrderItem,
} from "@/lib/api/special-order-items";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { uploadFailedMessage } from "@/lib/upload-error";

const NAME_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 200;
const inputClassName =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

export function SpecialOrderItemFormModal({
  open,
  onClose,
  onSaved,
  item,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  item: SpecialOrderItem | null;
}) {
  const isEditing = item !== null;
  const [nameKa, setNameKa] = useState(item?.name.ka ?? "");
  const [nameEn, setNameEn] = useState(item?.name.en ?? "");
  const [nameRu, setNameRu] = useState(item?.name.ru ?? "");
  const [descriptionKa, setDescriptionKa] = useState(item?.description?.ka ?? "");
  const [descriptionEn, setDescriptionEn] = useState(item?.description?.en ?? "");
  const [descriptionRu, setDescriptionRu] = useState(item?.description?.ru ?? "");
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [removeImage, setRemoveImage] = useState(false);
  const { file: imageFile, previewUrl, onChange: handleImageChange } = useFileUploadPreview(
    resolveMediaUrl(item?.imageUrl ?? null),
  );
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!nameKa.trim()) nextErrors.nameKa = "სავალდებულო ველი";
    if (!nameEn.trim()) nextErrors.nameEn = "სავალდებულო ველი";
    if (!nameRu.trim()) nextErrors.nameRu = "სავალდებულო ველი";
    const descriptions = [descriptionKa, descriptionEn, descriptionRu].map((value) => value.trim());
    const anyDescription = descriptions.some(Boolean);
    if (anyDescription && !descriptions.every(Boolean)) nextErrors.description = "შეავსეთ სამივე ენაზე ან დატოვეთ ცარიელი";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error("გთხოვთ შეასწოროთ ველები");
      return;
    }

    setLoading(true);
    try {
      const input = {
        name: { ka: nameKa.trim(), en: nameEn.trim(), ru: nameRu.trim() },
        description: anyDescription ? { ka: descriptions[0], en: descriptions[1], ru: descriptions[2] } : null,
        isActive,
      };
      const saved = isEditing ? await updateSpecialOrderItem(item.id, input) : await createSpecialOrderItem(input);

      try {
        if (imageFile) await uploadSpecialOrderItemImage(saved.id, imageFile);
        else if (removeImage && item?.imageUrl) await removeSpecialOrderItemImage(saved.id);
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
    { id: "item-name-ka", label: "დასახელება (ქართულად) *", value: nameKa, set: setNameKa, error: errors.nameKa },
    { id: "item-name-en", label: "დასახელება (ინგლისურად) *", value: nameEn, set: setNameEn, error: errors.nameEn },
    { id: "item-name-ru", label: "დასახელება (რუსულად) *", value: nameRu, set: setNameRu, error: errors.nameRu },
  ];
  const descriptionFields = [
    { id: "item-description-ka", label: "ქართულად", value: descriptionKa, set: setDescriptionKa },
    { id: "item-description-en", label: "ინგლისურად", value: descriptionEn, set: setDescriptionEn },
    { id: "item-description-ru", label: "რუსულად", value: descriptionRu, set: setDescriptionRu },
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

        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">მოკლე აღწერა (არასავალდებულო)</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {descriptionFields.map((field) => (
              <input
                key={field.id}
                id={field.id}
                aria-label={field.label}
                placeholder={field.label}
                value={field.value}
                maxLength={DESCRIPTION_MAX_LENGTH}
                onChange={(event) => field.set(event.target.value)}
                className={inputClassName}
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">მაგ.: „ორიგინალი და ანალოგი, ნებისმიერი მწარმოებლის“</p>
          <FieldError message={errors.description} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-image" className="text-sm font-medium">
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
            id="item-image"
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
