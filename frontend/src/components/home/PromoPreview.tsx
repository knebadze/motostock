"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { HeroSlider } from "@/components/home/HeroSlider";
import { SpecialOffersSection } from "@/components/home/SpecialOffersSection";
import type { Category } from "@/lib/api/categories";
import type { VehicleSearchData } from "@/lib/api/vehicle-catalog";
import type { SpecialOffer } from "@/lib/api/special-offers";
import { promoEndsLabel } from "@/lib/promo-ends";
import { PROMO_PREVIEW_STORAGE_KEY, type PromoPreviewDraft } from "@/lib/promo-preview";

// The admin form's draft, followed live: `storage` events fire in every
// other same-origin window when the form rewrites it. Server snapshot is
// undefined ("not read yet") — the draft only exists in this browser.
function subscribe(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === PROMO_PREVIEW_STORAGE_KEY) onChange();
  }
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

function readRawDraft(): string | null {
  try {
    return localStorage.getItem(PROMO_PREVIEW_STORAGE_KEY);
  } catch {
    return null;
  }
}

// A neutral stand-in next to the previewed offer, to show it as half of a
// two-offer row.
function placeholderOffer(offer: SpecialOffer): SpecialOffer {
  return {
    ...offer,
    id: -1,
    title: { ka: "სხვა შეთავაზება", en: "Another offer", ru: "Другое предложение" },
    highlight: null,
    imageUrl: null,
    wideImageUrl: null,
    backgroundColor: "#cbd5e1",
    titleColor: "#334155",
    buttonColor: "#334155",
  };
}

export function PromoPreview({
  categories,
  vehicleCatalog,
}: {
  categories: Category[];
  vehicleCatalog: VehicleSearchData;
}) {
  const tEnds = useTranslations("PromoEnds");
  const rawDraft = useSyncExternalStore(subscribe, readRawDraft, () => undefined);
  const loaded = rawDraft !== undefined;
  const draft = useMemo<PromoPreviewDraft | null>(() => {
    if (!rawDraft) return null;
    try {
      return JSON.parse(rawDraft) as PromoPreviewDraft;
    } catch {
      return null;
    }
  }, [rawDraft]);

  // A preview, not the live site: links don't navigate and nothing is
  // counted (the capture listener runs before React's own click handling).
  useEffect(() => {
    function blockLinks(event: MouseEvent) {
      if ((event.target as Element | null)?.closest("a")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("click", blockLinks, true);
    return () => window.removeEventListener("click", blockLinks, true);
  }, []);

  const banner = (
    <div className="bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground">
      გადახედვა — ასე გამოჩნდება საიტზე. ბმულები აქ არ მუშაობს; ცვლილებები ადმინიდან ავტომატურად აისახება.
    </div>
  );

  if (!loaded) return banner;
  if (!draft) {
    return (
      <>
        {banner}
        <p className="mx-auto max-w-xl px-4 py-16 text-center text-muted-foreground">
          გადასახედი არაფერია — გახსენით ადმინ პანელიდან, სლაიდის ან შეთავაზების ფორმის „გადახედვის“ ღილაკით.
        </p>
      </>
    );
  }

  if (draft.kind === "slide") {
    const { slide } = draft;
    return (
      <>
        {banner}
        <HeroSlider
          slides={[slide]}
          vehicleCatalog={vehicleCatalog}
          garageVehicles={[]}
          categories={categories}
          endsLabels={slide.endsAt ? { [slide.id]: promoEndsLabel(slide.endsAt, tEnds) } : {}}
        />
      </>
    );
  }

  const { offer } = draft;
  return (
    <>
      {banner}
      <p className="mx-auto max-w-site px-4 pt-6 text-sm font-semibold text-muted-foreground sm:px-6 lg:px-8">
        როცა რიგში ორი შეთავაზებაა:
      </p>
      <SpecialOffersSection title="სპეციალური შეთავაზებები" offers={[offer, placeholderOffer(offer)]} />
      <p className="mx-auto max-w-site px-4 text-sm font-semibold text-muted-foreground sm:px-6 lg:px-8">
        როცა რიგში მარტოა (გრძელი სურათით):
      </p>
      <SpecialOffersSection title="სპეციალური შეთავაზებები" offers={[offer]} />
    </>
  );
}
