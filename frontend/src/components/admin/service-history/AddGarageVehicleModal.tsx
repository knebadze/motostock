"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { Select, LONG_LIST_RENDER_CAP } from "@/components/shared/Select";
import { useVehicleSearchOptions } from "@/components/garage/useVehicleSearchOptions";
import { FieldError } from "@/components/shared/FieldError";
import { FormActions } from "@/components/shared/FormActions";
import { createGarageVehicleForUser } from "@/lib/api/garage";
import type { GarageVehicle } from "@/lib/api/vehicle-catalog";
import { ApiRequestError } from "@/lib/api/client";
import { workshopGarageVehicleFormSchema } from "@/lib/validation/workshop";
import { getFieldErrors, type FieldErrors } from "@/lib/validation/common";
import { formatVehicleCatalogLabel } from "@/lib/format";
import { catalogEntryCoversYear, catalogYearOptions } from "@/lib/vehicle-years";

type Option = { value: string; label: string };

function sortedOptions(byId: Map<number, string>): Option[] {
  return Array.from(byId, ([id, name]) => ({ value: String(id), label: name })).sort((x, y) =>
    x.label.localeCompare(y.label, "ka"),
  );
}

// Same picking order as the customer's own garage form: type → brand →
// model → year (→ variant, only when several catalog entries of that model
// cover the year). The catalog list is the storefront pickers' shared one
// (useVehicleSearchOptions), loaded when the modal opens.
export function AddGarageVehicleModal({
  open,
  onClose,
  onCreated,
  userId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (vehicle: GarageVehicle) => void;
  userId: number;
}) {
  const { options: catalog, failed: catalogFailed } = useVehicleSearchOptions(open);
  const [categoryId, setCategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [modelId, setModelId] = useState("");
  const [year, setYear] = useState("");
  const [variantId, setVariantId] = useState("");
  const [vin, setVin] = useState("");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const entries = useMemo(() => catalog ?? [], [catalog]);
  const typeOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const entry of entries) byId.set(entry.category.id, entry.category.name.ka);
    return sortedOptions(byId);
  }, [entries]);
  const categoryEntries = useMemo(
    () => entries.filter((entry) => String(entry.category.id) === categoryId),
    [entries, categoryId],
  );
  const brandOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const entry of categoryEntries) byId.set(entry.brand.id, entry.brand.name);
    return sortedOptions(byId);
  }, [categoryEntries]);
  const modelOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const entry of categoryEntries) {
      if (String(entry.brand.id) === brandId) byId.set(entry.model.id, entry.model.name);
    }
    return sortedOptions(byId);
  }, [categoryEntries, brandId]);
  const modelEntries = useMemo(
    () =>
      categoryEntries.filter(
        (entry) => String(entry.brand.id) === brandId && String(entry.model.id) === modelId,
      ),
    [categoryEntries, brandId, modelId],
  );
  const yearOptions = useMemo(
    () => catalogYearOptions(modelEntries).map((y) => ({ value: String(y), label: String(y) })),
    [modelEntries],
  );
  const yearEntries = useMemo(
    () => (year ? modelEntries.filter((entry) => catalogEntryCoversYear(entry, Number(year))) : []),
    [modelEntries, year],
  );
  // The chosen variant if it still fits, else the only entry covering the year.
  const vehicleCatalogId = yearEntries.some((entry) => String(entry.id) === variantId)
    ? variantId
    : yearEntries.length === 1
      ? String(yearEntries[0].id)
      : "";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const result = workshopGarageVehicleFormSchema.safeParse({ vehicleCatalogId, year, vin });
    if (!result.success) {
      setErrors(getFieldErrors(result.error));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const vehicle = await createGarageVehicleForUser(userId, {
        vehicleCatalogId: Number(result.data.vehicleCatalogId),
        year: Number(result.data.year),
        vin: result.data.vin?.trim() || null,
      });
      toast.success("ტრანსპორტი დაემატა");
      onCreated(vehicle);
      onClose();
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : "დამატება ვერ მოხერხდა";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="ტრანსპორტის დამატება">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {catalogFailed && <p className="text-sm text-destructive">კატალოგი ვერ ჩაიტვირთა — სცადეთ თავიდან.</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="workshop-vehicle-type" className="text-sm font-medium">
              ტექნიკის ტიპი *
            </label>
            <Select
              id="workshop-vehicle-type"
              options={typeOptions}
              value={categoryId}
              onChange={(value) => {
                setCategoryId(value);
                setBrandId("");
                setModelId("");
                setYear("");
              }}
              disabled={!catalog}
              placeholder={catalog ? "აირჩიეთ ტიპი" : "იტვირთება…"}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="workshop-vehicle-brand" className="text-sm font-medium">
              მარკა *
            </label>
            <Select
              id="workshop-vehicle-brand"
              options={brandOptions}
              value={brandId}
              onChange={(value) => {
                setBrandId(value);
                setModelId("");
                setYear("");
              }}
              searchable
              disabled={!categoryId}
              placeholder={categoryId ? "აირჩიეთ მარკა" : "ჯერ აირჩიეთ ტიპი"}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="workshop-vehicle-model" className="text-sm font-medium">
              მოდელი *
            </label>
            <Select
              id="workshop-vehicle-model"
              options={modelOptions}
              value={modelId}
              onChange={(value) => {
                setModelId(value);
                setYear("");
              }}
              searchable
              maxRenderedOptions={LONG_LIST_RENDER_CAP}

              disabled={!brandId}
              placeholder={brandId ? "აირჩიეთ მოდელი" : "ჯერ აირჩიეთ მარკა"}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="workshop-vehicle-year" className="text-sm font-medium">
              წელი *
            </label>
            <Select
              id="workshop-vehicle-year"
              options={yearOptions}
              value={year}
              onChange={setYear}
              disabled={!modelId}
              placeholder={modelId ? "აირჩიეთ წელი" : "ჯერ აირჩიეთ მოდელი"}
            />
            <FieldError message={errors.year} />
          </div>
        </div>

        {yearEntries.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="workshop-vehicle-variant" className="text-sm font-medium">
              ვარიანტი/მოდიფიკაცია *
            </label>
            <Select
              id="workshop-vehicle-variant"
              options={yearEntries.map((entry) => ({
                value: String(entry.id),
                label: entry.variant || formatVehicleCatalogLabel(entry),
              }))}
              value={vehicleCatalogId}
              onChange={setVariantId}
              placeholder="აირჩიეთ ვარიანტი"
            />
          </div>
        )}
        <FieldError message={errors.vehicleCatalogId} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="workshop-vehicle-vin" className="text-sm font-medium">
            VIN
          </label>
          <input
            id="workshop-vehicle-vin"
            value={vin}
            onChange={(event) => setVin(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <FieldError message={errors.vin} />
        </div>

        <FormActions onCancel={onClose} loading={loading} submitLabel="დამატება" />
      </form>
    </Modal>
  );
}
