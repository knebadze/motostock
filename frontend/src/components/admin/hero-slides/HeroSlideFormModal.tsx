"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { Select } from "@/components/shared/Select";
import { FieldError } from "@/components/shared/FieldError";
import { FormActions } from "@/components/shared/FormActions";
import { Toggle } from "@/components/shared/Toggle";
import { DateInput } from "@/components/shared/DateInput";
import { useFileUploadPreview } from "@/components/shared/useFileUploadPreview";
import { useCategoryScopedBrands } from "@/components/admin/shared/useCategoryScopedBrands";
import {
  createHeroSlide,
  updateHeroSlide,
  uploadHeroSlideImage,
  uploadHeroSlideMobileImage,
  deleteHeroSlideMobileImage,
  type HeroSlide,
  type HeroSlideTextPosition,
  type HeroSlideType,
  type HeroSlideVerticalPosition,
} from "@/lib/api/hero-slides";
import type { Category } from "@/lib/api/categories";
import type { ProductBrand } from "@/lib/api/product-brands";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { flattenTree } from "@/lib/categories-tree";
import {
  HERO_SLIDE_TYPE_DESCRIPTIONS as TYPE_DESCRIPTIONS,
  HERO_SLIDE_TYPE_OPTIONS as TYPE_OPTIONS,
} from "@/lib/hero-slide-labels";
import {
  HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH,
  HERO_SLIDE_SUBTITLE_MAX_LENGTH,
  HERO_SLIDE_TITLE_MAX_LENGTH,
  heroSlideFormSchema,
} from "@/lib/validation/hero-slides";
import { getFieldErrors, type FieldErrors } from "@/lib/validation/common";
import { uploadFailedMessage } from "@/lib/upload-error";
import { DEFAULT_HERO_OVERLAY_OPACITY, DEFAULT_HERO_TEXT_COLOR, heroOverlayBackground } from "@/lib/hero-slide-style";
import type { Collection } from "@/lib/api/collections";
import { PromoPreviewButtons } from "@/components/admin/shared/PromoPreviewButtons";
import {
  PREVIEW_SUBTITLE_CLASS,
  PREVIEW_HERO_TITLE_CLASS,
  TEXT_SIZE_OPTIONS,
  type TextSize,
} from "@/lib/text-size";

const TEXT_POSITION_OPTIONS: { value: HeroSlideTextPosition; label: string }[] = [
  { value: "LEFT", label: "მარცხნივ" },
  { value: "CENTER", label: "შუაში" },
  { value: "RIGHT", label: "მარჯვნივ" },
];

const VERTICAL_POSITION_OPTIONS: { value: HeroSlideVerticalPosition; label: string }[] = [
  { value: "TOP", label: "მაღლა" },
  { value: "MIDDLE", label: "შუაში" },
  { value: "BOTTOM", label: "დაბლა" },
];

function CharCount({ value, max }: { value: string; max: number }) {
  const isNearLimit = value.length > max * 0.9;
  return (
    <span className={`text-xs ${isNearLimit ? "text-amber-600" : "text-muted-foreground"}`}>
      {value.length}/{max}
    </span>
  );
}

// Text color swatches: white (default) and the brand yellow first, then a
// few that stay readable over a darkened photo. "სხვა ფერი" (the native
// color input) covers anything else.
const TEXT_COLOR_PALETTE = [
  { value: "#ffffff", label: "თეთრი (ნაგულისხმევი)" },
  { value: "#ffdc00", label: "ყვითელი (ლოგოს ფერი)" },
  { value: "#e4e6ea", label: "ღია ნაცრისფერი" },
  { value: "#0f172a", label: "შავი" },
  { value: "#f87171", label: "წითელი" },
  { value: "#fb923c", label: "ნარინჯისფერი" },
  { value: "#4ade80", label: "მწვანე" },
  { value: "#38bdf8", label: "ცისფერი" },
];

// Earliest of the given YYYY-MM-DD dates (string order = date order).
function earliestDate(dates: (string | null)[]): string | null {
  const present = dates.filter((date): date is string => !!date);
  return present.length > 0 ? present.sort()[0] : null;
}

export function HeroSlideFormModal({
  open,
  onClose,
  onSaved,
  slide,
  categories,
  productBrands,
  collections,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  slide: HeroSlide | null;
  categories: Category[];
  productBrands: ProductBrand[];
  collections: Collection[];
}) {
  const isEditing = slide !== null;

  const [type, setType] = useState<HeroSlideType>(slide?.type ?? "CTA");
  const [collectionId, setCollectionId] = useState(slide?.collection ? String(slide.collection.id) : "");
  const [titleKa, setTitleKa] = useState(slide?.title.ka ?? "");
  const [titleEn, setTitleEn] = useState(slide?.title.en ?? "");
  const [titleRu, setTitleRu] = useState(slide?.title.ru ?? "");
  const [subtitleKa, setSubtitleKa] = useState(slide?.subtitle?.ka ?? "");
  const [subtitleEn, setSubtitleEn] = useState(slide?.subtitle?.en ?? "");
  const [subtitleRu, setSubtitleRu] = useState(slide?.subtitle?.ru ?? "");
  const [buttonLabelKa, setButtonLabelKa] = useState(slide?.buttonLabel?.ka ?? "");
  const [buttonLabelEn, setButtonLabelEn] = useState(slide?.buttonLabel?.en ?? "");
  const [buttonLabelRu, setButtonLabelRu] = useState(slide?.buttonLabel?.ru ?? "");
  const [buttonLink, setButtonLink] = useState(slide?.buttonLink ?? "");
  const [discountCategoryId, setDiscountCategoryId] = useState(
    slide?.discountCategoryId ? String(slide.discountCategoryId) : "",
  );
  const [discountProductBrandId, setDiscountProductBrandId] = useState(
    slide?.discountProductBrandId ? String(slide.discountProductBrandId) : "",
  );
  const [textPosition, setTextPosition] = useState<HeroSlideTextPosition>(
    slide?.textPosition ?? "LEFT",
  );
  const [verticalPosition, setVerticalPosition] = useState<HeroSlideVerticalPosition>(
    slide?.verticalPosition ?? "BOTTOM",
  );
  const [titleSize, setTitleSize] = useState<TextSize>(slide?.titleSize ?? "AUTO");
  const [subtitleSize, setSubtitleSize] = useState<TextSize>(slide?.subtitleSize ?? "AUTO");
  const [isActive, setIsActive] = useState(slide?.isActive ?? true);
  const [endDate, setEndDate] = useState(slide?.endDate ?? "");
  // POSTER's button is optional — on when an existing poster already has one.
  const [posterButton, setPosterButton] = useState(slide?.type === "POSTER" && slide.buttonLabel != null);
  // null = default white (stored as null, so a later change of the default
  // still applies to slides nobody recolored).
  const [textColor, setTextColor] = useState<string | null>(slide?.textColor ?? null);
  const [overlayOpacity, setOverlayOpacity] = useState(slide?.overlayOpacity ?? DEFAULT_HERO_OVERLAY_OPACITY);
  const { file: imageFile, previewUrl, onChange: handleImageChange } = useFileUploadPreview(
    resolveMediaUrl(slide?.imageUrl ?? null),
  );
  const {
    file: mobileImageFile,
    previewUrl: mobilePreviewUrl,
    onChange: handleMobileImageChange,
    reset: resetMobileImage,
  } = useFileUploadPreview(resolveMediaUrl(slide?.mobileImageUrl ?? null));
  // The saved phone image was removed in this form (applied on save).
  const [mobileImageRemoved, setMobileImageRemoved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const categoryOptions = [
    { value: "", label: "ყველა კატეგორია" },
    ...flattenTree(categories).map((category) => ({
      value: String(category.id),
      label: `${"— ".repeat(category.depth)}${category.name.ka}`,
    })),
  ];
  const brandOptions = useCategoryScopedBrands(productBrands, discountCategoryId, discountProductBrandId);
  const handleDiscountCategoryChange = (value: string) => {
    setDiscountCategoryId(value);
    setDiscountProductBrandId("");
  };

  // Which button fields apply: CTA/DISCOUNT always have a button, POSTER
  // only when switched on; the link is typed for CTA and POSTER (DISCOUNT's
  // is computed).
  const hasButton =
    type === "CTA" || type === "DISCOUNT" || type === "COLLECTION" || (type === "POSTER" && posterButton);
  const hasButtonLink = type === "CTA" || (type === "POSTER" && posterButton);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const result = heroSlideFormSchema.safeParse({
      type,
      title: { ka: titleKa, en: titleEn, ru: titleRu },
      subtitleKa,
      subtitleEn,
      subtitleRu,
      buttonLabelKa,
      buttonLabelEn,
      buttonLabelRu,
      buttonLink,
      posterButton,
      collectionId,
    });
    if (!result.success) {
      setErrors(getFieldErrors(result.error));
      toast.error("გთხოვთ შეასწოროთ ველები");
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const hasSubtitle = subtitleKa.trim() || subtitleEn.trim() || subtitleRu.trim();
      const input = {
        type,
        title: { ka: titleKa.trim(), en: titleEn.trim(), ru: titleRu.trim() },
        subtitle: hasSubtitle
          ? { ka: subtitleKa.trim(), en: subtitleEn.trim(), ru: subtitleRu.trim() }
          : null,
        buttonLabel: hasButton
          ? { ka: buttonLabelKa.trim(), en: buttonLabelEn.trim(), ru: buttonLabelRu.trim() }
          : null,
        buttonLink: hasButtonLink ? buttonLink.trim() : null,
        discountCategoryId:
          type === "DISCOUNT" && discountCategoryId ? Number(discountCategoryId) : null,
        discountProductBrandId:
          type === "DISCOUNT" && discountProductBrandId ? Number(discountProductBrandId) : null,
        collectionId: type === "COLLECTION" && collectionId ? Number(collectionId) : null,
        textPosition,
        verticalPosition,
        titleSize,
        subtitleSize,
        textColor,
        overlayOpacity,
        isActive,
        endDate: endDate || null,
      };

      const saved = isEditing ? await updateHeroSlide(slide.id, input) : await createHeroSlide(input);

      if (imageFile) {
        try {
          await uploadHeroSlideImage(saved.id, imageFile);
        } catch (error) {
          toast.error(uploadFailedMessage("სლაიდი შენახულია, მაგრამ სურათის ატვირთვა ვერ მოხერხდა", error));
          onSaved();
          onClose();
          return;
        }
      }

      try {
        if (mobileImageFile) {
          await uploadHeroSlideMobileImage(saved.id, mobileImageFile);
        } else if (mobileImageRemoved && slide?.mobileImageUrl) {
          await deleteHeroSlideMobileImage(saved.id);
        }
      } catch (error) {
        toast.error(uploadFailedMessage("სლაიდი შენახულია, მაგრამ მობილური სურათის შენახვა ვერ მოხერხდა", error));
        onSaved();
        onClose();
        return;
      }

      toast.success(isEditing ? "სლაიდი განახლდა" : "სლაიდი დაემატა");
      onSaved();
      onClose();
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : "შენახვა ვერ მოხერხდა";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  // The form's current, unsaved state as a storefront HeroSlide — for the
  // "გადახედვა" preview window (lib/promo-preview.ts).
  const previewCollection = collections.find((collection) => String(collection.id) === collectionId) ?? null;
  const previewSlide: HeroSlide = {
    id: slide?.id ?? 0,
    type,
    title: { ka: titleKa, en: titleEn, ru: titleRu },
    subtitle:
      subtitleKa.trim() || subtitleEn.trim() || subtitleRu.trim()
        ? { ka: subtitleKa, en: subtitleEn, ru: subtitleRu }
        : null,
    imageUrl: previewUrl,
    mobileImageUrl: mobileImageRemoved ? null : mobilePreviewUrl,
    buttonLabel: hasButton ? { ka: buttonLabelKa, en: buttonLabelEn, ru: buttonLabelRu } : null,
    buttonLink: hasButtonLink ? buttonLink : null,
    discountCategoryId: type === "DISCOUNT" && discountCategoryId ? Number(discountCategoryId) : null,
    discountProductBrandId: type === "DISCOUNT" && discountProductBrandId ? Number(discountProductBrandId) : null,
    bulkDiscountEvent: type === "DISCOUNT" ? (slide?.bulkDiscountEvent ?? null) : null,
    promoCode: type === "DISCOUNT" ? (slide?.promoCode ?? null) : null,
    collection:
      type === "COLLECTION" && previewCollection
        ? { id: previewCollection.id, slug: previewCollection.slug, isLive: previewCollection.isLive }
        : null,
    endsAt: earliestDate([
      endDate || null,
      type === "COLLECTION"
        ? (previewCollection?.endDate ?? null)
        : type === "DISCOUNT" && (slide?.bulkDiscountEvent || slide?.promoCode)
          ? (slide?.endsAt ?? null)
          : null,
    ]),
    textPosition,
    verticalPosition,
    titleSize,
    subtitleSize,
    textColor,
    overlayOpacity,
    isActive,
    endDate: endDate || null,
    sortOrder: slide?.sortOrder ?? 0,
    clickCount: slide?.clickCount ?? 0,
    createdAt: slide?.createdAt ?? new Date().toISOString(),
    updatedAt: slide?.updatedAt ?? new Date().toISOString(),
  };

  return (
    <Modal open={open} onClose={onClose} title={isEditing ? "სლაიდის რედაქტირება" : "ახალი სლაიდი"} size="2xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="hero-type" className="text-sm font-medium">
            ტიპი *
          </label>
          <Select
            id="hero-type"
            options={TYPE_OPTIONS}
            value={type}
            onChange={(value) => setType(value as HeroSlideType)}
          />
          <p className="text-xs text-muted-foreground">{TYPE_DESCRIPTIONS[type]}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="hero-title-ka" className="text-sm font-medium">
                სათაური (ქართულად) *
              </label>
              <CharCount value={titleKa} max={HERO_SLIDE_TITLE_MAX_LENGTH} />
            </div>
            <input
              id="hero-title-ka"
              value={titleKa}
              maxLength={HERO_SLIDE_TITLE_MAX_LENGTH}
              onChange={(event) => setTitleKa(event.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <FieldError message={errors["title.ka"]} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="hero-title-en" className="text-sm font-medium">
                სათაური (ინგლისურად) *
              </label>
              <CharCount value={titleEn} max={HERO_SLIDE_TITLE_MAX_LENGTH} />
            </div>
            <input
              id="hero-title-en"
              value={titleEn}
              maxLength={HERO_SLIDE_TITLE_MAX_LENGTH}
              onChange={(event) => setTitleEn(event.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <FieldError message={errors["title.en"]} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="hero-title-ru" className="text-sm font-medium">
                სათაური (რუსულად) *
              </label>
              <CharCount value={titleRu} max={HERO_SLIDE_TITLE_MAX_LENGTH} />
            </div>
            <input
              id="hero-title-ru"
              value={titleRu}
              maxLength={HERO_SLIDE_TITLE_MAX_LENGTH}
              onChange={(event) => setTitleRu(event.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <FieldError message={errors["title.ru"]} />
          </div>

          {(type !== "POSTER" || posterButton) && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="hero-text-position" className="text-sm font-medium">
                  {type === "POSTER" ? "ღილაკის ჰორიზონტალური პოზიცია" : "ტექსტის ჰორიზონტალური პოზიცია"}
                </label>
                <Select
                  id="hero-text-position"
                  options={TEXT_POSITION_OPTIONS}
                  value={textPosition}
                  onChange={(value) => setTextPosition(value as HeroSlideTextPosition)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="hero-vertical-position" className="text-sm font-medium">
                  {type === "POSTER" ? "ღილაკის ვერტიკალური პოზიცია" : "ტექსტის ვერტიკალური პოზიცია"}
                </label>
                <Select
                  id="hero-vertical-position"
                  options={VERTICAL_POSITION_OPTIONS}
                  value={verticalPosition}
                  onChange={(value) => setVerticalPosition(value as HeroSlideVerticalPosition)}
                />
              </div>
            </>
          )}
        </div>

        {type !== "POSTER" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="hero-title-size" className="text-sm font-medium">
                სათაურის ზომა
              </label>
              <Select
                id="hero-title-size"
                options={TEXT_SIZE_OPTIONS}
                value={titleSize}
                onChange={(value) => setTitleSize(value as TextSize)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="hero-subtitle-size" className="text-sm font-medium">
                ქვესათაურის ზომა
              </label>
              <Select
                id="hero-subtitle-size"
                options={TEXT_SIZE_OPTIONS}
                value={subtitleSize}
                onChange={(value) => setSubtitleSize(value as TextSize)}
              />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              „ავტომატური“ — საიტის ნაგულისხმევი ზომა. შედეგს ქვემოთ, გადახედვაში ნახავთ (კომპიუტერზე და ტელეფონზე).
            </p>
          </div>
        )}

        {type !== "POSTER" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="hero-subtitle-ka" className="text-sm font-medium">
                  ქვესათაური (ქართულად)
                </label>
                <CharCount value={subtitleKa} max={HERO_SLIDE_SUBTITLE_MAX_LENGTH} />
              </div>
              <input
                id="hero-subtitle-ka"
                value={subtitleKa}
                maxLength={HERO_SLIDE_SUBTITLE_MAX_LENGTH}
                onChange={(event) => setSubtitleKa(event.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="hero-subtitle-en" className="text-sm font-medium">
                  ქვესათაური (ინგლისურად)
                </label>
                <CharCount value={subtitleEn} max={HERO_SLIDE_SUBTITLE_MAX_LENGTH} />
              </div>
              <input
                id="hero-subtitle-en"
                value={subtitleEn}
                maxLength={HERO_SLIDE_SUBTITLE_MAX_LENGTH}
                onChange={(event) => setSubtitleEn(event.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="hero-subtitle-ru" className="text-sm font-medium">
                  ქვესათაური (რუსულად)
                </label>
                <CharCount value={subtitleRu} max={HERO_SLIDE_SUBTITLE_MAX_LENGTH} />
              </div>
              <input
                id="hero-subtitle-ru"
                value={subtitleRu}
                maxLength={HERO_SLIDE_SUBTITLE_MAX_LENGTH}
                onChange={(event) => setSubtitleRu(event.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
        )}

        {type === "POSTER" && (
          <label className="flex items-center gap-3 text-sm font-medium">
            <Toggle checked={posterButton} onChange={setPosterButton} />
            ღილაკის ჩვენება სურათზე
          </label>
        )}

        {hasButton && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="hero-button-ka" className="text-sm font-medium">
                    ღილაკის ტექსტი (ქართულად) *
                  </label>
                  <CharCount value={buttonLabelKa} max={HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH} />
                </div>
                <input
                  id="hero-button-ka"
                  value={buttonLabelKa}
                  maxLength={HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH}
                  onChange={(event) => setButtonLabelKa(event.target.value)}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <FieldError message={errors.buttonLabelKa} />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="hero-button-en" className="text-sm font-medium">
                    ღილაკის ტექსტი (ინგლისურად) *
                  </label>
                  <CharCount value={buttonLabelEn} max={HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH} />
                </div>
                <input
                  id="hero-button-en"
                  value={buttonLabelEn}
                  maxLength={HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH}
                  onChange={(event) => setButtonLabelEn(event.target.value)}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <FieldError message={errors.buttonLabelEn} />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="hero-button-ru" className="text-sm font-medium">
                    ღილაკის ტექსტი (რუსულად) *
                  </label>
                  <CharCount value={buttonLabelRu} max={HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH} />
                </div>
                <input
                  id="hero-button-ru"
                  value={buttonLabelRu}
                  maxLength={HERO_SLIDE_BUTTON_LABEL_MAX_LENGTH}
                  onChange={(event) => setButtonLabelRu(event.target.value)}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <FieldError message={errors.buttonLabelRu} />
              </div>

              {hasButtonLink && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="hero-button-link" className="text-sm font-medium">
                    ღილაკის ბმული *
                  </label>
                  <input
                    id="hero-button-link"
                    value={buttonLink}
                    onChange={(event) => setButtonLink(event.target.value)}
                    placeholder="/shop?onSale=true"
                    className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono outline-none focus:border-primary"
                  />
                  <FieldError message={errors.buttonLink} />
                </div>
              )}

              {type === "COLLECTION" && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="hero-collection" className="text-sm font-medium">
                    კოლექცია *
                  </label>
                  <Select
                    id="hero-collection"
                    options={collections.map((collection) => ({
                      value: String(collection.id),
                      label: `${collection.name.ka}${collection.isLive ? "" : " (ახლა არ ჩანს)"}`,
                    }))}
                    value={collectionId}
                    onChange={setCollectionId}
                    searchable
                    placeholder="აირჩიეთ კოლექცია"
                  />
                  <FieldError message={errors.collectionId} />
                  {collections.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      კოლექცია ჯერ არ არსებობს — ჯერ შექმენით „კოლექციების“ გვერდზე.
                    </p>
                  )}
                </div>
              )}

              {type === "DISCOUNT" && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="hero-discount-category" className="text-sm font-medium">
                      კატეგორია (არასავალდებულო)
                    </label>
                    <Select
                      id="hero-discount-category"
                      options={categoryOptions}
                      value={discountCategoryId}
                      onChange={handleDiscountCategoryChange}
                      searchable
                      placeholder="ყველა კატეგორია"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="hero-discount-brand" className="text-sm font-medium">
                      ბრენდი (არასავალდებულო)
                    </label>
                    <Select
                      id="hero-discount-brand"
                      options={brandOptions}
                      value={discountProductBrandId}
                      onChange={setDiscountProductBrandId}
                      searchable
                      placeholder="ყველა ბრენდი"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    თუ არცერთი არ აირჩევა, ღილაკი გადავა ზოგად ფასდაკლების გვერდზე. კატეგორია
                    ან/და ბრენდის მითითებით ღილაკი მხოლოდ იმ ფასდაკლებაზე გადავა (მაგ.
                    &quot;ზეთები&quot; + &quot;Motul&quot;).
                  </p>
                </>
              )}
            </div>
          </>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="hero-image" className="text-sm font-medium">
            ფონური სურათი
          </label>
          <p className="text-xs text-muted-foreground">
            რეკომენდებული ზომა: 1920×480px (თანაფარდობა 4:1 — ზუსტად ასე ჩანს დიდ ეკრანზე), მაქს. 5MB, ფორმატი:
            jpg/png/webp. პატარა ეკრანებზე სურათის გვერდები იჭრება, ამიტომ ტექსტი და მთავარი ობიექტი ცენტრში,
            ~1000px სიგანის ზოლში მოათავსეთ.
          </p>
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="" className="h-40 w-full rounded-lg border border-border object-cover" />
          )}
          <input
            id="hero-image"
            type="file"
            accept="image/*"
            onChange={handleImageChange}
            className="text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="hero-mobile-image" className="text-sm font-medium">
            მობილური სურათი (არასავალდებულო)
          </label>
          <p className="text-xs text-muted-foreground">
            ჩანს მხოლოდ ტელეფონზე (640px-ზე ვიწრო ეკრანი), სადაც სლაიდერი ფართო ბანერის ნაცვლად 4:3 ჩარჩოა. რეკომენდებული
            ზომა: 1200×900px (თანაფარდობა 4:3), მაქს. 5MB, ფორმატი: jpg/png/webp. თუ სლაიდერში ძიების ფორმიანი სლაიდიც
            არის, ტელეფონზე ჩარჩო უფრო მაღალია — მთავარი შიგთავსი ცენტრში მოათავსეთ. თუ არ ატვირთავთ, ტელეფონზე მთავარი
            სურათი გამოჩნდება, გვერდებმოჭრილი.
          </p>
          {mobilePreviewUrl && !mobileImageRemoved && (
            <div className="flex items-end gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mobilePreviewUrl}
                alt=""
                className="aspect-4/3 w-48 rounded-lg border border-border object-cover"
              />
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
            id="hero-mobile-image"
            type="file"
            accept="image/*"
            onChange={(event) => {
              handleMobileImageChange(event);
              if (event.target.files?.[0]) setMobileImageRemoved(false);
            }}
            className="text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border"
          />
        </div>

        {type !== "POSTER" && (
          <div className="flex flex-col gap-4 rounded-xl border border-border p-4">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">ტექსტის ფერი</span>
              <div className="flex flex-wrap items-center gap-2">
                {TEXT_COLOR_PALETTE.map((swatch) => {
                  const isSelected = (textColor ?? DEFAULT_HERO_TEXT_COLOR) === swatch.value;
                  return (
                    <button
                      key={swatch.value}
                      type="button"
                      onClick={() => setTextColor(swatch.value === DEFAULT_HERO_TEXT_COLOR ? null : swatch.value)}
                      title={swatch.label}
                      aria-label={swatch.label}
                      aria-pressed={isSelected}
                      className={`size-8 rounded-full border border-border transition-shadow ${
                        isSelected ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
                      }`}
                      style={{ backgroundColor: swatch.value }}
                    />
                  );
                })}
                <label
                  className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 text-xs text-muted-foreground"
                  title="სხვა ფერი"
                >
                  <input
                    type="color"
                    value={textColor ?? DEFAULT_HERO_TEXT_COLOR}
                    onChange={(event) => setTextColor(event.target.value.toLowerCase())}
                    className="size-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                  სხვა ფერი
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label htmlFor="hero-overlay-opacity" className="text-sm font-medium">
                  სურათის ჩამუქება
                </label>
                <span className="text-xs text-muted-foreground">{overlayOpacity}%</span>
              </div>
              <input
                id="hero-overlay-opacity"
                type="range"
                min={0}
                max={100}
                step={5}
                value={overlayOpacity}
                onChange={(event) => setOverlayOpacity(Number(event.target.value))}
                className="w-full accent-primary"
              />
              <p className="text-xs text-muted-foreground">
                0% — ჩამუქების გარეშე. რაც მეტია, მით უფრო მუქია სურათი ქვემოდან და მით უკეთ იკითხება ტექსტი.
                ნაგულისხმევი: {DEFAULT_HERO_OVERLAY_OPACITY}%.
              </p>
            </div>

            {/* Live preview — same overlay/colors as the storefront slider. */}
            <div className="relative flex h-40 items-end overflow-hidden rounded-lg border border-border bg-muted p-4">
              {previewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="" className="absolute inset-0 size-full object-cover" />
              )}
              <div className="absolute inset-0" style={{ background: heroOverlayBackground(overlayOpacity) }} />
              <div className="relative flex flex-col gap-1" style={{ color: textColor ?? DEFAULT_HERO_TEXT_COLOR }}>
                <span className={`font-extrabold tracking-tight ${PREVIEW_HERO_TITLE_CLASS[titleSize]}`}>
                  {titleKa.trim() || "სათაური"}
                </span>
                {subtitleKa.trim() && (
                  <span className={`opacity-90 ${PREVIEW_SUBTITLE_CLASS[subtitleSize]}`}>{subtitleKa.trim()}</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="hero-end-date" className="text-sm font-medium">
            დასრულების თარიღი (არასავალდებულო)
          </label>
          <DateInput id="hero-end-date" value={endDate} onChange={setEndDate} placeholder="უვადო" />
          <p className="text-xs text-muted-foreground">
            ამ დღის შემდეგ სლაიდი აღარ გამოჩნდება და ავტომატური დავალება მას არააქტიურად გადაიყვანს. ვადის
            გაგრძელებისას სლაიდი ხელახლა ჩართეთ.
          </p>
        </div>

        <label className="flex items-center gap-3 text-sm font-medium">
          <Toggle checked={isActive} onChange={setIsActive} />
          აქტიურია
        </label>

        <PromoPreviewButtons draft={{ kind: "slide", slide: previewSlide }} />

        <FormActions onCancel={onClose} loading={loading} />
      </form>
    </Modal>
  );
}
