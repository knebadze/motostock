"use client";

import { useEffect, useState } from "react";
import { openPromoPreview, writePromoPreviewDraft, type PromoPreviewDraft } from "@/lib/promo-preview";

// "გადახედვა" for the slide / special-offer forms: writes the form's
// current (unsaved) state for the preview window and keeps it in sync while
// the admin edits — see lib/promo-preview.ts.
export function PromoPreviewButtons({ draft }: { draft: PromoPreviewDraft }) {
  const [opened, setOpened] = useState(false);
  const serialized = JSON.stringify(draft);

  useEffect(() => {
    if (opened) writePromoPreviewDraft(JSON.parse(serialized) as PromoPreviewDraft);
  }, [opened, serialized]);

  function open(device: "desktop" | "mobile") {
    writePromoPreviewDraft(draft);
    setOpened(true);
    openPromoPreview(device);
  }

  const buttonClassName =
    "rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-text";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-3">
      <span className="text-sm font-medium">გადახედვა გამოქვეყნებამდე:</span>
      <button type="button" onClick={() => open("desktop")} className={buttonClassName}>
        🖥 კომპიუტერზე
      </button>
      <button type="button" onClick={() => open("mobile")} className={buttonClassName}>
        📱 ტელეფონზე
      </button>
      <span className="text-xs text-muted-foreground">
        იხსნება ახალ ფანჯარაში. ცვლილებები იქ ავტომატურად აისახება, ფორმის შენახვა არ არის საჭირო.
      </span>
    </div>
  );
}
