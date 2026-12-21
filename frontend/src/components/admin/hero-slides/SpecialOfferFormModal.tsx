"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { FieldError } from "@/components/shared/FieldError";
import { FormActions } from "@/components/shared/FormActions";
import { Toggle } from "@/components/shared/Toggle";
import { Select } from "@/components/shared/Select";
import { DateInput } from "@/components/shared/DateInput";
import { useFileUploadPreview } from "@/components/shared/useFileUploadPreview";
import { useCategoryScopedBrands } from "@/components/admin/shared/useCategoryScopedBrands";
import {
  createSpecialOffer,
  updateSpecialOffer,
  uploadSpecialOfferImage,
  uploadSpecialOfferWideImage,
  type SpecialOffer,
  type SpecialOfferLinkType,
} from "@/lib/api/special-offers";
import type { Collection } from "@/lib/api/collections";
import type { Category } from "@/lib/api/categories";
import type { ProductBrand } from "@/lib/api/product-brands";
import { listBulkDiscountEvents } from "@/lib/api/bulk-discount-events";
import { listPromoCodes } from "@/lib/api/promo-codes";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { flattenTree } from "@/lib/categories-tree";
import { uploadFailedMessage } from "@/lib/upload-error";
import { isSafeLink, UNSAFE_LINK_MESSAGE } from "@/lib/safe-link";
import { contrastRatio, MIN_CONTRAST_LARGE_TEXT, MIN_CONTRAST_NORMAL_TEXT } from "@/lib/color-contrast";
import { PromoPreviewButtons } from "@/components/admin/shared/PromoPreviewButtons";
import {
  PREVIEW_HIGHLIGHT_CLASS,
  PREVIEW_TITLE_CLASS,
  TEXT_SIZE_OPTIONS,
  resolveHighlightSize,
  type TextSize,
} from "@/lib/text-size";

type Localized = { ka: string; en: string; ru: string };
type SelectOption = { value: string; label: string };

const inputClassName =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const fileInputClassName =
  "text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border";
const LANGS = [
  { key: "ka", label: "ქართულად" },
  { key: "en", label: "ინგლისურად" },
  { key: "ru", label: "რუსულად" },
] as const;

const LINK_TYPE_OPTIONS: { value: SpecialOfferLinkType; label: string }[] = [
  { value: "COLLECTION", label: "კოლექცია" },
  { value: "BULK_EVENT", label: "ფასდაკლების ივენთი" },
  { value: "PROMO_CODE", label: "პრომოკოდი" },
  { value: "SALE", label: "ფასდაკლებული პროდუქტები (კატეგორია/ბრენდი)" },
  { value: "CUSTOM", label: "სხვა ბმული" },
];

// Defaults match the mockup: navy card, white title, logo-yellow accent.
const DEFAULT_COLORS = {
  backgroundColor: "#14213d",
  titleColor: "#ffffff",
  highlightColor: "#ffdc00",
  buttonColor: "#ffffff",
};

const COLOR_FIELDS = [
  { key: "backgroundColor", label: "ფონი" },
  { key: "titleColor", label: "სათაური" },
  { key: "highlightColor", label: "ხაზგასმული ტექსტი" },
  { key: "buttonColor", label: "ღილაკი" },
] as const;

const COLOR_SWATCHES = ["#14213d", "#0f172a", "#1e293b", "#7f1d1d", "#14532d", "#ffffff", "#ffdc00", "#f87171", "#38bdf8"];

function LocalizedInputs({
  idPrefix,
  label,
  value,
  onChange,
  maxLength,
  required,
  error,
}: {
  idPrefix: string;
  label: string;
  value: Localized;
  onChange: (value: Localized) => void;
  maxLength: number;
  required?: boolean;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-3 sm:grid-cols-3">
        {LANGS.map((lang) => (
          <div key={lang.key} className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-${lang.key}`} className="text-sm font-medium">
              {label} ({lang.label}){required ? " *" : ""}
            </label>
            <input
              id={`${idPrefix}-${lang.key}`}
              value={value[lang.key]}
              maxLength={maxLength}
              onChange={(event) => onChange({ ...value, [lang.key]: event.target.value })}
              className={inputClassName}
            />
          </div>
        ))}
      </div>
      <FieldError message={error} />
    </div>
  );
}

// Same look as the storefront card (SpecialOffersSection.tsx), in plain
// markup — the admin panel has no next-intl/locale routing context.
function OfferPreview({
  wide,
  imageUrl,
  colors,
  title,
  highlight,
  buttonLabel,
  titleSize,
  highlightSize,
}: {
  wide: boolean;
  imageUrl: string | null;
  colors: typeof DEFAULT_COLORS;
  title: string;
  highlight: string;
  buttonLabel: string;
  titleSize: TextSize;
  highlightSize: TextSize;
}) {
  return (
    <div
      className={`relative flex rounded-2xl ${wide ? "aspect-6/1" : "aspect-3/1"}`}
      style={{ backgroundColor: colors.backgroundColor }}
    >
      <div className="absolute inset-0 overflow-hidden rounded-2xl">
        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover object-right" />
        )}
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to right, ${colors.backgroundColor} 0%, ${colors.backgroundColor} 40%, ${colors.backgroundColor}00 70%)`,
          }}
        />
      </div>
      <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white">
        მთავრდება …
      </span>
      <div className="relative flex max-w-[65%] flex-col justify-center gap-0.5 p-4">
        <p className={`font-extrabold leading-tight ${PREVIEW_TITLE_CLASS[titleSize]}`} style={{ color: colors.titleColor }}>
          {title || "სათაური"}
        </p>
        {highlight && (
          <p
            className={`font-black leading-tight ${PREVIEW_HIGHLIGHT_CLASS[resolveHighlightSize(highlightSize, highlight)]}`}
            style={{ color: colors.highlightColor }}
          >
            {highlight}
          </p>
        )}
        <span className="mt-1.5 text-xs font-semibold" style={{ color: colors.buttonColor }}>
          {buttonLabel || "ნახვა"} →
        </span>
      </div>
    </div>
  );
}

export function SpecialOfferFormModal({
  open,
  onClose,
  onSaved,
  offer,
  collections,
  categories,
  productBrands,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  offer: SpecialOffer | null;
  collections: Collection[];
  categories: Category[];
  productBrands: ProductBrand[];
}) {
  const isEditing = offer !== null;
  const [title, setTitle] = useState<Localized>(offer?.title ?? { ka: "", en: "", ru: "" });
  const [highlight, setHighlight] = useState<Localized>(offer?.highlight ?? { ka: "", en: "", ru: "" });
  const [titleSize, setTitleSize] = useState<TextSize>(offer?.titleSize ?? "AUTO");
  const [highlightSize, setHighlightSize] = useState<TextSize>(offer?.highlightSize ?? "AUTO");
  const [buttonLabel, setButtonLabel] = useState<Localized>(
    offer?.buttonLabel ?? { ka: "ნახვა", en: "View", ru: "Смотреть" },
  );
  const [colors, setColors] = useState({
    backgroundColor: offer?.backgroundColor ?? DEFAULT_COLORS.backgroundColor,
    titleColor: offer?.titleColor ?? DEFAULT_COLORS.titleColor,
    highlightColor: offer?.highlightColor ?? DEFAULT_COLORS.highlightColor,
    buttonColor: offer?.buttonColor ?? DEFAULT_COLORS.buttonColor,
  });
  const [linkType, setLinkType] = useState<SpecialOfferLinkType>(offer?.linkType ?? "COLLECTION");
  const [customLink, setCustomLink] = useState(offer?.customLink ?? "");
  const [collectionId, setCollectionId] = useState(offer?.collectionId ? String(offer.collectionId) : "");
  const [bulkDiscountEventId, setBulkDiscountEventId] = useState(
    offer?.bulkDiscountEventId ? String(offer.bulkDiscountEventId) : "",
  );
  const [promoCodeId, setPromoCodeId] = useState(offer?.promoCodeId ? String(offer.promoCodeId) : "");
  const [categoryId, setCategoryId] = useState(offer?.categoryId ? String(offer.categoryId) : "");
  const [productBrandId, setProductBrandId] = useState(offer?.productBrandId ? String(offer.productBrandId) : "");
  const [startDate, setStartDate] = useState(offer?.startDate ?? "");
  const [endDate, setEndDate] = useState(offer?.endDate ?? "");
  const [isActive, setIsActive] = useState(offer?.isActive ?? true);
  const [eventOptions, setEventOptions] = useState<SelectOption[] | null>(null);
  const [promoOptions, setPromoOptions] = useState<SelectOption[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);

  const { file: imageFile, previewUrl, onChange: handleImageChange } = useFileUploadPreview(
    resolveMediaUrl(offer?.imageUrl ?? null),
  );
  const {
    file: wideImageFile,
    previewUrl: widePreviewUrl,
    onChange: handleWideImageChange,
  } = useFileUploadPreview(resolveMediaUrl(offer?.wideImageUrl ?? null));

  // Campaign pickers load on demand — only when that link type is picked.
  useEffect(() => {
    if (!open || linkType !== "BULK_EVENT" || eventOptions) return;
    listBulkDiscountEvents({ pageSize: 100 })
      .then((page) =>
        setEventOptions(
          page.items.map((event) => ({
            value: String(event.id),
            label: `${event.nameKa} (−${event.discountPercent}%, ${event.startDate.slice(0, 10)} — ${event.endDate.slice(0, 10)})`,
          })),
        ),
      )
      .catch(() => setEventOptions([]));
  }, [open, linkType, eventOptions]);

  useEffect(() => {
    if (!open || linkType !== "PROMO_CODE" || promoOptions) return;
    Promise.all([listPromoCodes({ domain: "PRODUCT", status: "active" }), listPromoCodes({ domain: "VEHICLE", status: "active" })])
      .then(([products, vehicles]) =>
        setPromoOptions(
          [...products, ...vehicles].map((code) => ({
            value: String(code.id),
            label: `${code.code} (−${code.discountPercent}%, ${code.domain === "VEHICLE" ? "ტრანსპორტი" : "პროდუქტები"})`,
          })),
        ),
      )
      .catch(() => setPromoOptions([]));
  }, [open, linkType, promoOptions]);

  const categoryOptions = [
    { value: "", label: "ყველა კატეგორია" },
    ...flattenTree(categories).map((category) => ({
      value: String(category.id),
      label: `${"— ".repeat(category.depth)}${category.name.ka}`,
    })),
  ];
  const brandOptions = useCategoryScopedBrands(productBrands, categoryId, productBrandId);
  const handleCategoryChange = (value: string) => {
    setCategoryId(value);
    setProductBrandId("");
  };

  // Readability against the card background (the text sits on the solid
  // background-color side of the card). A warning, not a block — the
  // admin may know their image makes it work.
  const contrastWarnings = [
    { label: "სათაური", color: colors.titleColor, min: MIN_CONTRAST_LARGE_TEXT, shown: true },
    { label: "ხაზგასმული ტექსტი", color: colors.highlightColor, min: MIN_CONTRAST_LARGE_TEXT, shown: Boolean(highlight.ka.trim()) },
    { label: "ღილაკი", color: colors.buttonColor, min: MIN_CONTRAST_NORMAL_TEXT, shown: true },
  ]
    .filter((item) => item.shown)
    .map((item) => ({ ...item, ratio: contrastRatio(item.color, colors.backgroundColor) }))
    .filter((item) => item.ratio < item.min)
    .map(
      (item) =>
        `${item.label} ფონზე ცუდად იკითხება (კონტრასტი ${item.ratio.toFixed(1)}:1, საჭიროა მინიმუმ ${item.min}:1)`,
    );

  function validate(): boolean {
    const next: Record<string, string | undefined> = {};
    const filled = (value: Localized) => [value.ka, value.en, value.ru].map((part) => part.trim());
    if (!filled(title).every(Boolean)) next.title = "შეავსეთ სათაური სამივე ენაზე";
    const highlightParts = filled(highlight);
    if (highlightParts.some(Boolean) && !highlightParts.every(Boolean)) {
      next.highlight = "ხაზგასმული ტექსტი შეავსეთ სამივე ენაზე, ან დატოვეთ ცარიელი";
    }
    if (!filled(buttonLabel).every(Boolean)) next.buttonLabel = "შეავსეთ ღილაკის ტექსტი სამივე ენაზე";
    if (linkType === "CUSTOM" && !customLink.trim()) next.link = "შეავსეთ ბმული";
    else if (linkType === "CUSTOM" && !isSafeLink(customLink.trim())) next.link = UNSAFE_LINK_MESSAGE;
    if (linkType === "COLLECTION" && !collectionId) next.link = "აირჩიეთ კოლექცია";
    if (linkType === "BULK_EVENT" && !bulkDiscountEventId) next.link = "აირჩიეთ ივენთი";
    if (linkType === "PROMO_CODE" && !promoCodeId) next.link = "აირჩიეთ პრომოკოდი";
    if (!startDate) next.startDate = "აირჩიეთ დაწყების თარიღი";
    if (!endDate) next.endDate = "აირჩიეთ დასრულების თარიღი";
    else if (startDate && startDate > endDate) next.endDate = "დასრულება დაწყებაზე ადრე ვერ იქნება";
    setErrors(next);
    return Object.values(next).every((message) => !message);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const trim = (value: Localized) => ({ ka: value.ka.trim(), en: value.en.trim(), ru: value.ru.trim() });
      const toId = (value: string) => (value ? Number(value) : null);
      const input = {
        title: trim(title),
        highlight: highlight.ka.trim() ? trim(highlight) : null,
        buttonLabel: trim(buttonLabel),
        titleSize,
        highlightSize,
        ...colors,
        linkType,
        customLink: linkType === "CUSTOM" ? customLink.trim() : null,
        collectionId: linkType === "COLLECTION" ? toId(collectionId) : null,
        bulkDiscountEventId: linkType === "BULK_EVENT" ? toId(bulkDiscountEventId) : null,
        promoCodeId: linkType === "PROMO_CODE" ? toId(promoCodeId) : null,
        categoryId: linkType === "SALE" ? toId(categoryId) : null,
        productBrandId: linkType === "SALE" ? toId(productBrandId) : null,
        startDate,
        endDate,
        isActive,
      };
      const saved = isEditing ? await updateSpecialOffer(offer.id, input) : await createSpecialOffer(input);

      try {
        if (imageFile) await uploadSpecialOfferImage(saved.id, imageFile);
        if (wideImageFile) await uploadSpecialOfferWideImage(saved.id, wideImageFile);
      } catch (error) {
        toast.error(uploadFailedMessage("შეთავაზება შენახულია, მაგრამ სურათის ატვირთვა ვერ მოხერხდა", error));
        onSaved();
        onClose();
        return;
      }

      toast.success(isEditing ? "შეთავაზება განახლდა" : "შეთავაზება დაემატა");
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "შენახვა ვერ მოხერხდა");
    } finally {
      setLoading(false);
    }
  }

  // The form's current, unsaved state as a storefront SpecialOffer — for
  // the "გადახედვა" preview window (lib/promo-preview.ts).
  const previewCollection =
    linkType === "COLLECTION" ? (collections.find((collection) => String(collection.id) === collectionId) ?? null) : null;
  const previewEndDate = endDate || startDate || new Date().toISOString().slice(0, 10);
  const previewOffer: SpecialOffer = {
    id: offer?.id ?? 0,
    title,
    highlight: highlight.ka.trim() ? highlight : null,
    buttonLabel,
    imageUrl: previewUrl,
    wideImageUrl: widePreviewUrl,
    ...colors,
    titleSize,
    highlightSize,
    linkType,
    customLink: linkType === "CUSTOM" ? customLink : null,
    collectionId: previewCollection?.id ?? null,
    bulkDiscountEventId: linkType === "BULK_EVENT" && bulkDiscountEventId ? Number(bulkDiscountEventId) : null,
    promoCodeId: linkType === "PROMO_CODE" && promoCodeId ? Number(promoCodeId) : null,
    categoryId: linkType === "SALE" && categoryId ? Number(categoryId) : null,
    productBrandId: linkType === "SALE" && productBrandId ? Number(productBrandId) : null,
    link: { collectionSlug: previewCollection?.slug ?? null, bulkEventTargetType: null, promoCodeDomain: null, promoCodeCategory: null },
    startDate: startDate || previewEndDate,
    endDate: previewEndDate,
    endsAt:
      previewCollection?.endDate && previewCollection.endDate < previewEndDate ? previewCollection.endDate : previewEndDate,
    isActive,
    isLive: true,
    sortOrder: offer?.sortOrder ?? 0,
    clickCount: offer?.clickCount ?? 0,
    createdAt: offer?.createdAt ?? new Date().toISOString(),
    updatedAt: offer?.updatedAt ?? new Date().toISOString(),
  };

  return (
    <Modal open={open} onClose={onClose} title={isEditing ? "შეთავაზების რედაქტირება" : "ახალი შეთავაზება"} size="2xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <LocalizedInputs idPrefix="offer-title" label="სათაური" value={title} onChange={setTitle} maxLength={60} required error={errors.title} />
        <LocalizedInputs
          idPrefix="offer-highlight"
          label="ხაზგასმული ტექსტი"
          value={highlight}
          onChange={setHighlight}
          maxLength={40}
          error={errors.highlight}
        />
        <p className="-mt-3 text-xs text-muted-foreground">მაგ. „-20%“ ან „უფასო მონტაჟი“ — დიდი შრიფტით, სათაურის ქვეშ. არასავალდებულოა.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="offer-title-size" className="text-sm font-medium">
              სათაურის ზომა
            </label>
            <Select
              id="offer-title-size"
              options={TEXT_SIZE_OPTIONS}
              value={titleSize}
              onChange={(value) => setTitleSize(value as TextSize)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="offer-highlight-size" className="text-sm font-medium">
              ხაზგასმული ტექსტის ზომა
            </label>
            <Select
              id="offer-highlight-size"
              options={TEXT_SIZE_OPTIONS}
              value={highlightSize}
              onChange={(value) => setHighlightSize(value as TextSize)}
            />
          </div>
        </div>
        <p className="-mt-3 text-xs text-muted-foreground">
          „ავტომატური“: ხაზგასმული ტექსტი სიგრძის მიხედვით პატარავდება (მოკლე — დიდი, გრძელი — პატარა). ტექსტი
          ბარათზე არასდროს მოიჭრება — თუ არ ეტევა, ბარათი სიმაღლეში იზრდება. შედეგი ქვემოთ გადახედვაში ჩანს.
        </p>
        <LocalizedInputs
          idPrefix="offer-button"
          label="ღილაკის ტექსტი"
          value={buttonLabel}
          onChange={setButtonLabel}
          maxLength={30}
          required
          error={errors.buttonLabel}
        />

        <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold">ფერები</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {COLOR_FIELDS.map((field) => (
              <div key={field.key} className="flex flex-col gap-2">
                <span className="text-sm font-medium">{field.label}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColors({ ...colors, [field.key]: swatch })}
                      aria-label={`${field.label}: ${swatch}`}
                      aria-pressed={colors[field.key] === swatch}
                      className={`size-6 rounded-full border border-border ${
                        colors[field.key] === swatch ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                  <input
                    type="color"
                    value={colors[field.key]}
                    onChange={(event) => setColors({ ...colors, [field.key]: event.target.value.toLowerCase() })}
                    aria-label={`${field.label}: სხვა ფერი`}
                    title="სხვა ფერი"
                    className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </div>
              </div>
            ))}
          </div>
          {contrastWarnings.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {contrastWarnings.map((warning) => (
                <li key={warning}>⚠ {warning}</li>
              ))}
            </ul>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold">სად გადადის</legend>
          <Select
            id="offer-link-type"
            options={LINK_TYPE_OPTIONS}
            value={linkType}
            onChange={(value) => setLinkType(value as SpecialOfferLinkType)}
          />
          {linkType === "COLLECTION" && (
            <Select
              id="offer-collection"
              searchable
              options={collections.map((collection) => ({
                value: String(collection.id),
                label: `${collection.name.ka}${collection.isLive ? "" : " (ახლა არ ჩანს)"}`,
              }))}
              value={collectionId}
              onChange={setCollectionId}
              placeholder="აირჩიეთ კოლექცია"
            />
          )}
          {linkType === "BULK_EVENT" && (
            <Select
              id="offer-event"
              searchable
              options={eventOptions ?? []}
              value={bulkDiscountEventId}
              onChange={setBulkDiscountEventId}
              placeholder={eventOptions ? "აირჩიეთ ივენთი" : "იტვირთება…"}
            />
          )}
          {linkType === "PROMO_CODE" && (
            <Select
              id="offer-promo"
              searchable
              options={promoOptions ?? []}
              value={promoCodeId}
              onChange={setPromoCodeId}
              placeholder={promoOptions ? "აირჩიეთ პრომოკოდი" : "იტვირთება…"}
            />
          )}
          {linkType === "SALE" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Select id="offer-category" searchable options={categoryOptions} value={categoryId} onChange={handleCategoryChange} />
              <Select id="offer-brand" searchable options={brandOptions} value={productBrandId} onChange={setProductBrandId} />
            </div>
          )}
          {linkType === "CUSTOM" && (
            <input
              value={customLink}
              onChange={(event) => setCustomLink(event.target.value)}
              placeholder="/service"
              aria-label="ბმული"
              className={`${inputClassName} font-mono`}
            />
          )}
          <FieldError message={errors.link} />
          <p className="text-xs text-muted-foreground">
            თუ არჩეული კოლექცია, ივენთი ან პრომოკოდი აღარ მოქმედებს, შეთავაზება ავტომატურად იმალება.
          </p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="offer-start" className="text-sm font-medium">
              დაწყება *
            </label>
            <DateInput id="offer-start" value={startDate} onChange={setStartDate} />
            <FieldError message={errors.startDate} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="offer-end" className="text-sm font-medium">
              დასრულება *
            </label>
            <DateInput id="offer-end" value={endDate} onChange={setEndDate} min={startDate || undefined} />
            <FieldError message={errors.endDate} />
          </div>
        </div>
        <p className="-mt-3 text-xs text-muted-foreground">
          დასრულების დღის ბოლოს შეთავაზება საიტიდან ქრება და იმავე ღამეს ავტომატურად იშლება.
        </p>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="offer-image" className="text-sm font-medium">
              მოკლე სურათი (ნახევარი რიგი)
            </label>
            <p className="text-xs text-muted-foreground">
              1320×440px (3:1). ჩანს, როცა რიგში ორი შეთავაზებაა, და ყოველთვის ტელეფონზე. პროდუქტი მარჯვენა მხარეს
              მოათავსეთ — მარცხნივ ტექსტი დგება.
            </p>
            <input id="offer-image" type="file" accept="image/*" onChange={handleImageChange} className={fileInputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="offer-wide-image" className="text-sm font-medium">
              გრძელი სურათი (სრული რიგი)
            </label>
            <p className="text-xs text-muted-foreground">
              2640×440px (6:1). ჩანს, როცა შეთავაზება რიგში მარტოა (მაგ. წყვილის ვადა ამოიწურა). თუ არ ატვირთავთ,
              მოკლე სურათი გაიწელება.
            </p>
            <input
              id="offer-wide-image"
              type="file"
              accept="image/*"
              onChange={handleWideImageChange}
              className={fileInputClassName}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium">გადახედვა</span>
          <div className="grid gap-3 sm:grid-cols-2">
            <OfferPreview
              wide={false}
              imageUrl={previewUrl}
              colors={colors}
              title={title.ka.trim()}
              highlight={highlight.ka.trim()}
              buttonLabel={buttonLabel.ka.trim()}
              titleSize={titleSize}
              highlightSize={highlightSize}
            />
          </div>
          <OfferPreview
            wide
            imageUrl={widePreviewUrl ?? previewUrl}
            colors={colors}
            title={title.ka.trim()}
            highlight={highlight.ka.trim()}
            buttonLabel={buttonLabel.ka.trim()}
            titleSize={titleSize}
            highlightSize={highlightSize}
          />
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
          <p className="text-sm font-medium">აქტიური</p>
          <Toggle checked={isActive} onChange={setIsActive} label="აქტიური" />
        </div>

        <PromoPreviewButtons draft={{ kind: "offer", offer: previewOffer }} />

        <FormActions onCancel={onClose} loading={loading} />
      </form>
    </Modal>
  );
}
