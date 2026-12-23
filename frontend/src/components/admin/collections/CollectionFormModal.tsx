"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { FieldError } from "@/components/shared/FieldError";
import { FormActions } from "@/components/shared/FormActions";
import { Toggle } from "@/components/shared/Toggle";
import { Select } from "@/components/shared/Select";
import { DateInput } from "@/components/shared/DateInput";
import { RemoteSearchSelect } from "@/components/shared/RemoteSearchSelect";
import { LocalizedNameFields, type LocalizedNameValue } from "@/components/shared/LocalizedNameFields";
import { useFileUploadPreview } from "@/components/shared/useFileUploadPreview";
import {
  createCollection,
  deleteCollectionMobileImage,
  previewCollectionCount,
  updateCollection,
  uploadCollectionImage,
  uploadCollectionMobileImage,
  type Collection,
} from "@/lib/api/collections";
import type { Category } from "@/lib/api/categories";
import { listProductBrands, type ProductBrand } from "@/lib/api/product-brands";
import { searchProductsForPicker } from "@/lib/api/products";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { flattenTree, slugify } from "@/lib/categories-tree";
import { uploadFailedMessage } from "@/lib/upload-error";
import { revalidatePublicCache } from "@/lib/api/revalidate";

const inputClassName =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const fileInputClassName =
  "text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border";
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PREVIEW_DEBOUNCE_MS = 400;

type PickedProduct = { id: number; name: string };

type CategoryRow = { key: number; categoryId: string; brandIds: string[] };

type Option = { value: string; label: string };

// One category rule row. Its brand list is only the brands of that
// category — linked to it, an ancestor or a subcategory (same scope as the
// promo-code form, listProductBrands with includeDescendants). An already
// selected brand outside that scope stays listed, so nothing is dropped
// silently.
function CategoryRuleRow({
  row,
  index,
  categoryOptions,
  allBrandOptions,
  onChange,
  onRemove,
}: {
  row: CategoryRow;
  index: number;
  categoryOptions: Option[];
  allBrandOptions: Option[];
  onChange: (patch: Partial<Omit<CategoryRow, "key">>) => void;
  onRemove: () => void;
}) {
  const [loaded, setLoaded] = useState<{ categoryId: string; options: Option[] } | null>(null);

  useEffect(() => {
    if (!row.categoryId) return;
    let cancelled = false;
    listProductBrands(Number(row.categoryId), { includeDescendants: true })
      .then((brands) => {
        if (!cancelled) {
          setLoaded({
            categoryId: row.categoryId,
            options: brands.map((brand) => ({ value: String(brand.id), label: brand.name })),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded({ categoryId: row.categoryId, options: allBrandOptions });
      });
    return () => {
      cancelled = true;
    };
  }, [row.categoryId, allBrandOptions]);

  const scoped = loaded && loaded.categoryId === row.categoryId ? loaded.options : null;
  const brandOptions = scoped
    ? [
        ...scoped,
        ...allBrandOptions.filter(
          (option) => row.brandIds.includes(option.value) && !scoped.some((item) => item.value === option.value),
        ),
      ]
    : [];

  return (
    <div className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <Select
        id={`collection-category-${row.key}`}
        ariaLabel={`კატეგორია ${index + 1}`}
        searchable
        options={categoryOptions}
        value={row.categoryId}
        onChange={(value) => onChange({ categoryId: value, brandIds: [] })}
        placeholder="აირჩიეთ კატეგორია"
      />
      <Select
        id={`collection-category-brands-${row.key}`}
        ariaLabel={`კატეგორია ${index + 1} — ბრენდები`}
        multiple
        searchable
        options={brandOptions}
        value={row.brandIds}
        onChange={(value) => onChange({ brandIds: value })}
        disabled={!row.categoryId || !scoped}
        placeholder={!row.categoryId ? "ჯერ აირჩიეთ კატეგორია" : scoped ? "ყველა ბრენდი" : "იტვირთება…"}
      />
      <button
        type="button"
        onClick={onRemove}
        aria-label={`კატეგორია ${index + 1} — წაშლა`}
        className="h-10 rounded-lg border border-border px-3 text-sm text-muted-foreground transition-colors hover:border-destructive hover:text-destructive"
      >
        ✕
      </button>
    </div>
  );
}

// The header link's default background — a strong sale red (white text).
const DEFAULT_HEADER_COLOR = "#d62828";

export function CollectionFormModal({
  open,
  onClose,
  onSaved,
  collection,
  categories,
  productBrands,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  collection: Collection | null;
  categories: Category[];
  productBrands: ProductBrand[];
}) {
  const isEditing = collection !== null;
  const [name, setName] = useState<LocalizedNameValue>(collection?.name ?? { ka: "", en: "", ru: "" });
  const [slug, setSlug] = useState(collection?.slug ?? "");
  // Auto-fill the slug from the English name until the admin edits it.
  const [slugTouched, setSlugTouched] = useState(isEditing);
  const [description, setDescription] = useState<LocalizedNameValue>(
    collection?.description ?? { ka: "", en: "", ru: "" },
  );
  const [startDate, setStartDate] = useState(collection?.startDate ?? "");
  const [endDate, setEndDate] = useState(collection?.endDate ?? "");
  const [newSince, setNewSince] = useState(collection?.newSince ?? "");
  const [youtubeUrl, setYoutubeUrl] = useState(collection?.youtubeUrl ?? "");
  // Category rule rows: a category (with its subcategories) and, optionally,
  // only some of its brands. A deleted brand's leftover id is dropped here.
  const knownBrandIds = new Set(productBrands.map((brand) => String(brand.id)));
  const [categoryRows, setCategoryRows] = useState<CategoryRow[]>(() =>
    (collection?.categories ?? []).map((row, index) => ({
      key: index,
      categoryId: String(row.categoryId),
      brandIds: row.brandIds.map(String).filter((id) => knownBrandIds.has(id)),
    })),
  );
  const [brandIds, setBrandIds] = useState<string[]>(
    (collection?.brandIds ?? []).map(String).filter((id) => knownBrandIds.has(id)),
  );
  const [products, setProducts] = useState<PickedProduct[]>(collection?.products ?? []);
  const [pickerValue, setPickerValue] = useState("");
  const [isActive, setIsActive] = useState(collection?.isActive ?? true);
  const [onSaleOnly, setOnSaleOnly] = useState(collection?.onSaleOnly ?? false);
  const [showInHeader, setShowInHeader] = useState(collection?.showInHeader ?? false);
  const [headerColor, setHeaderColor] = useState(collection?.headerColor ?? DEFAULT_HEADER_COLOR);
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);

  const { file: imageFile, previewUrl, onChange: handleImageChange } = useFileUploadPreview(
    resolveMediaUrl(collection?.imageUrl ?? null),
  );
  const {
    file: mobileImageFile,
    previewUrl: mobilePreviewUrl,
    onChange: handleMobileImageChange,
    reset: resetMobileImage,
  } = useFileUploadPreview(resolveMediaUrl(collection?.mobileImageUrl ?? null));
  const [mobileImageRemoved, setMobileImageRemoved] = useState(false);

  const categoryOptions = flattenTree(categories).map((category) => ({
    value: String(category.id),
    label: `${"— ".repeat(category.depth)}${category.name.ka}`,
  }));
  // Memoized: each category row refetches its scoped brands when this changes.
  const brandOptions = useMemo(
    () => productBrands.map((brand) => ({ value: String(brand.id), label: brand.name })),
    [productBrands],
  );
  const categoryRulesInput = categoryRows
    .filter((row) => row.categoryId)
    .map((row) => ({ categoryId: Number(row.categoryId), brandIds: row.brandIds.map(Number) }));
  const categoryRulesKey = JSON.stringify(categoryRulesInput);

  function updateCategoryRow(key: number, patch: Partial<Omit<CategoryRow, "key">>) {
    setCategoryRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  // Live "N products match" counter — debounced, re-run whenever a rule or
  // the hand-picked list changes.
  const productIdsKey = products.map((product) => product.id).join(",");
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const count = await previewCollectionCount({
          categories: JSON.parse(categoryRulesKey) as typeof categoryRulesInput,
          brandIds: brandIds.map(Number),
          newSince: newSince || null,
          onSaleOnly,
          productIds: productIdsKey ? productIdsKey.split(",").map(Number) : [],
        });
        if (!cancelled) setMatchCount(count);
      } catch {
        if (!cancelled) setMatchCount(null);
      }
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, categoryRulesKey, brandIds, newSince, onSaleOnly, productIdsKey]);

  const searchProductOptions = useCallback(
    async (query: string) => {
      const pickedIds = new Set(products.map((product) => product.id));
      return (await searchProductsForPicker(query))
        .filter((product) => !pickedIds.has(product.id))
        .map((product) => ({ value: String(product.id), label: `${product.name} — ${product.categoryName}` }));
    },
    [products],
  );

  function validate(): boolean {
    const next: Record<string, string | undefined> = {};
    if (!name.ka.trim()) next["name.ka"] = "შეავსეთ სახელი (ქართულად)";
    if (!name.en.trim()) next["name.en"] = "შეავსეთ სახელი (ინგლისურად)";
    if (!name.ru.trim()) next["name.ru"] = "შეავსეთ სახელი (რუსულად)";
    if (!SLUG_PATTERN.test(slug)) next.slug = "მხოლოდ პატარა ლათინური ასოები, ციფრები და დეფისი";
    const descriptionParts = [description.ka, description.en, description.ru].map((part) => part.trim());
    if (descriptionParts.some(Boolean) && !descriptionParts.every(Boolean)) {
      next.description = "აღწერა შეავსეთ სამივე ენაზე, ან დატოვეთ ცარიელი";
    }
    if (startDate && endDate && startDate > endDate) next.endDate = "დასრულება დაწყებაზე ადრე ვერ იქნება";
    setErrors(next);
    return Object.values(next).every((message) => !message);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const hasDescription = description.ka.trim() !== "";
      const input = {
        slug,
        name: { ka: name.ka.trim(), en: name.en.trim(), ru: name.ru.trim() },
        description: hasDescription
          ? { ka: description.ka.trim(), en: description.en.trim(), ru: description.ru.trim() }
          : null,
        startDate: startDate || null,
        endDate: endDate || null,
        newSince: newSince || null,
        youtubeUrl: youtubeUrl.trim() || null,
        isActive,
        onSaleOnly,
        showInHeader,
        headerColor,
        categories: categoryRulesInput,
        brandIds: brandIds.map(Number),
        productIds: products.map((product) => product.id),
      };
      const saved = isEditing ? await updateCollection(collection.id, input) : await createCollection(input);
      // The storefront header caches its collection link — refresh it now
      // (fire-and-forget: the 60s TTL catches up if this fails).
      void revalidatePublicCache("collection-header");

      try {
        if (imageFile) await uploadCollectionImage(saved.id, imageFile);
        if (mobileImageFile) await uploadCollectionMobileImage(saved.id, mobileImageFile);
        else if (mobileImageRemoved && collection?.mobileImageUrl) await deleteCollectionMobileImage(saved.id);
      } catch (error) {
        toast.error(uploadFailedMessage("კოლექცია შენახულია, მაგრამ სურათის შენახვა ვერ მოხერხდა", error));
        onSaved();
        onClose();
        return;
      }

      toast.success(isEditing ? "კოლექცია განახლდა" : "კოლექცია დაემატა");
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "შენახვა ვერ მოხერხდა");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEditing ? "კოლექციის რედაქტირება" : "ახალი კოლექცია"} size="2xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <LocalizedNameFields
            idPrefix="collection-name"
            value={name}
            onChange={setName}
            onEnglishChange={(value) => {
              if (!slugTouched) setSlug(slugify(value));
            }}
            errors={{ ka: errors["name.ka"], en: errors["name.en"], ru: errors["name.ru"] }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="collection-slug" className="text-sm font-medium">
            ბმული (slug) *
          </label>
          <input
            id="collection-slug"
            value={slug}
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.target.value);
            }}
            placeholder="alpinestars-new-collection"
            className={`${inputClassName} font-mono`}
          />
          <p className="text-xs text-muted-foreground">გვერდის მისამართი: /collections/{slug || "…"}</p>
          <FieldError message={errors.slug} />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {(["ka", "en", "ru"] as const).map((lang) => (
            <div key={lang} className="flex flex-col gap-1.5">
              <label htmlFor={`collection-description-${lang}`} className="text-sm font-medium">
                აღწერა ({lang === "ka" ? "ქართულად" : lang === "en" ? "ინგლისურად" : "რუსულად"})
              </label>
              <textarea
                id={`collection-description-${lang}`}
                value={description[lang]}
                onChange={(event) => setDescription({ ...description, [lang]: event.target.value })}
                maxLength={1000}
                rows={3}
                className={inputClassName}
              />
            </div>
          ))}
        </div>
        <FieldError message={errors.description} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="collection-youtube" className="text-sm font-medium">
            ვიდეო (YouTube-ის ბმული)
          </label>
          <input
            id="collection-youtube"
            value={youtubeUrl}
            onChange={(event) => setYoutubeUrl(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            maxLength={300}
            className={inputClassName}
          />
          <p className="text-xs text-muted-foreground">
            არასავალდებულო. გვერდის ბანერზე გამოჩნდება „ვიდეოს ნახვის“ ღილაკი, რომელიც ვიდეოს pop-up-ში გახსნის.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="collection-start" className="text-sm font-medium">
              დაწყების თარიღი
            </label>
            <DateInput id="collection-start" value={startDate} onChange={setStartDate} placeholder="დაუყოვნებლივ" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="collection-end" className="text-sm font-medium">
              დასრულების თარიღი
            </label>
            <DateInput id="collection-end" value={endDate} onChange={setEndDate} placeholder="უვადო" min={startDate || undefined} />
            <FieldError message={errors.endDate} />
          </div>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          ვადის გასვლის შემდეგ კოლექცია ავტომატურად არააქტიური გახდება, მისი გვერდი მაღაზიაზე გადამისამართდება, სლაიდი დაიმალება, ხოლო 30 დღის შემდეგ
          კოლექცია სლაიდებიანად ავტომატურად წაიშლება.
        </p>

        <fieldset className="flex flex-col gap-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold">პროდუქტები</legend>
          <p className="text-xs text-muted-foreground">
            პროდუქტი კოლექციაშია, თუ ხვდება <span className="font-semibold">რომელიმე</span> კატეგორიის სტრიქონში ან
            „ბრენდებში ყველა კატეგორიიდან“ — და თან აკმაყოფილებს ქვემოთ ჩართულ პირობებს (თარიღი, ფასდაკლება). ხელით
            დამატებული პროდუქტი ყოველთვის კოლექციაშია. თუ არაფერია შევსებული — მხოლოდ ხელით დამატებულები.
          </p>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">კატეგორიები (ქვეკატეგორიების ჩათვლით)</span>
            {categoryRows.map((row, index) => (
              <CategoryRuleRow
                key={row.key}
                row={row}
                index={index}
                categoryOptions={categoryOptions}
                allBrandOptions={brandOptions}
                onChange={(patch) => updateCategoryRow(row.key, patch)}
                onRemove={() => setCategoryRows((rows) => rows.filter((item) => item.key !== row.key))}
              />
            ))}
            <button
              type="button"
              onClick={() =>
                setCategoryRows((rows) => [
                  ...rows,
                  { key: Math.max(-1, ...rows.map((item) => item.key)) + 1, categoryId: "", brandIds: [] },
                ])
              }
              className="self-start text-sm font-medium text-primary-text hover:underline"
            >
              + კატეგორიის დამატება
            </button>
            <p className="text-xs text-muted-foreground">
              თითო კატეგორიას საკუთარი ბრენდები: მაგ. ჩაფხუტი — Alpinestars, AGV; საწვიმარი — ყველა ბრენდი.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 sm:w-1/2">
            <label htmlFor="collection-brands" className="text-sm font-medium">
              ბრენდები ყველა კატეგორიიდან
            </label>
            <Select
              id="collection-brands"
              multiple
              searchable
              options={brandOptions}
              value={brandIds}
              onChange={setBrandIds}
              placeholder="არცერთი"
            />
            <p className="text-xs text-muted-foreground">მაგ. Alpinestars — მისი ყველა პროდუქტი, ნებისმიერ კატეგორიაში.</p>
          </div>

          <div className="flex flex-col gap-1.5 sm:w-1/2">
            <label htmlFor="collection-new-since" className="text-sm font-medium">
              მხოლოდ დამატებულები ამ თარიღიდან
            </label>
            <DateInput id="collection-new-since" value={newSince} onChange={setNewSince} placeholder="ნებისმიერ დროს" />
            <p className="text-xs text-muted-foreground">„ახალი კოლექციისთვის“ — ძველი პროდუქტები არ მოხვდება.</p>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">მხოლოდ ფასდაკლებული პროდუქტები</p>
              <p className="mt-1 text-xs text-muted-foreground">
                მხოლოდ ის, რაზეც ახლა ფასდაკლება მოქმედებს. სხვა წესის გარეშე — ყველა ფასდაკლებული პროდუქტი
                („შავი პარასკევი“); ბრენდთან ერთად — მაგ. მხოლოდ ფასდაკლებული Alpinestars.
              </p>
            </div>
            <Toggle checked={onSaleOnly} onChange={setOnSaleOnly} label="მხოლოდ ფასდაკლებული პროდუქტები" />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">ხელით დამატებული პროდუქტები</span>
            <RemoteSearchSelect
              search={searchProductOptions}
              value={pickerValue}
              onChange={(value, option) => {
                setPickerValue("");
                if (!value || !option) return;
                setProducts((current) =>
                  current.some((product) => product.id === Number(value))
                    ? current
                    : [...current, { id: Number(value), name: option.label.split(" — ")[0] }],
                );
              }}
              placeholder="მოძებნეთ და დაამატეთ პროდუქტი"
              ariaLabel="პროდუქტის დამატება კოლექციაში"
            />
            {products.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {products.map((product) => (
                  <li
                    key={product.id}
                    className="flex items-center gap-1.5 rounded-full border border-border bg-muted py-1 pl-3 pr-1.5 text-xs"
                  >
                    {product.name}
                    <button
                      type="button"
                      onClick={() => setProducts((current) => current.filter((item) => item.id !== product.id))}
                      aria-label={`${product.name} — ამოღება`}
                      className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-border hover:text-foreground"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            კოლექციაში ხვდება:{" "}
            <span className="font-semibold">{matchCount === null ? "…" : `${matchCount} პროდუქტი`}</span>
            {matchCount === 0 && <span className="text-destructive"> — კოლექცია ცარიელი იქნება</span>}
          </p>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="collection-image" className="text-sm font-medium">
            ბანერი
          </label>
          <p className="text-xs text-muted-foreground">
            ჩანს კოლექციის გვერდის თავში. რეკომენდებული ზომა: 1800×600px (3:1), მაქს. 5MB, jpg/png/webp. სახელი და
            აღწერა ბანერს ზემოდან, ქვედა მარცხენა კუთხეში ედება.
          </p>
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="" className="aspect-3/1 w-full rounded-lg border border-border object-cover" />
          )}
          <input id="collection-image" type="file" accept="image/*" onChange={handleImageChange} className={fileInputClassName} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="collection-mobile-image" className="text-sm font-medium">
            მობილური ბანერი (არასავალდებულო)
          </label>
          <p className="text-xs text-muted-foreground">
            ჩანს მხოლოდ ტელეფონზე. რეკომენდებული ზომა: 1200×900px (4:3). თუ არ ატვირთავთ, მთავარი ბანერი გამოჩნდება.
          </p>
          {mobilePreviewUrl && !mobileImageRemoved && (
            <div className="flex items-end gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mobilePreviewUrl} alt="" className="aspect-4/3 w-48 rounded-lg border border-border object-cover" />
              <button
                type="button"
                onClick={() => {
                  resetMobileImage(null);
                  setMobileImageRemoved(true);
                }}
                className="text-sm font-semibold text-destructive hover:underline"
              >
                წაშლა
              </button>
            </div>
          )}
          <input
            id="collection-mobile-image"
            type="file"
            accept="image/*"
            onChange={(event) => {
              handleMobileImageChange(event);
              if (event.target.files?.[0]) setMobileImageRemoved(false);
            }}
            className={fileInputClassName}
          />
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
          <div>
            <p className="text-sm font-medium">აქტიური</p>
            <p className="mt-1 text-xs text-muted-foreground">გამორთული კოლექციის გვერდი მაღაზიაზე გადამისამართდება.</p>
          </div>
          <Toggle checked={isActive} onChange={setIsActive} label="აქტიური" />
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">ჰედერში გამოჩენა</p>
              <p className="mt-1 text-xs text-muted-foreground">
                კოლექციის სახელი გამოკვეთილ ბმულად ჩნდება საიტის მენიუში (კომპიუტერზე — კატეგორიების ზოლში,
                ტელეფონზე — მენიუს თავში) მხოლოდ მაშინ, როცა კოლექცია აქტიურია და ვადაშია. ერთდროულად ერთი:
                აქ ჩართვა სხვა კოლექციაზე ავტომატურად გამორთავს.
              </p>
            </div>
            <Toggle checked={showInHeader} onChange={setShowInHeader} label="ჰედერში გამოჩენა" />
          </div>
          {showInHeader && (
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="collection-header-color" className="text-sm font-medium">
                ფერი
              </label>
              <input
                id="collection-header-color"
                type="color"
                value={headerColor}
                onChange={(event) => setHeaderColor(event.target.value.toLowerCase())}
                className="h-9 w-14 cursor-pointer rounded border border-border bg-background"
              />
              <span
                className="rounded-full px-3 py-1.5 text-sm font-bold text-white"
                style={{ backgroundColor: headerColor }}
              >
                {name.ka.trim() || "კოლექციის სახელი"}
              </span>
              <span className="text-xs text-muted-foreground">ასე გამოჩნდება მენიუში (ტექსტი თეთრია).</span>
            </div>
          )}
        </div>

        <FormActions onCancel={onClose} loading={loading} />
      </form>
    </Modal>
  );
}
