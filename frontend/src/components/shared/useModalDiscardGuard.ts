"use client";

import { useTranslations } from "next-intl";
import type { ModalDiscardGuard } from "./Modal";

// Translated labels for Modal's unsaved-changes prompt on storefront form
// modals (Modal itself can't call next-intl — it's also used under /admin,
// outside the provider, where its Georgian defaults apply).
export function useModalDiscardGuard(): ModalDiscardGuard {
  const t = useTranslations("Common.modal");
  return {
    message: t("discardMessage"),
    confirmLabel: t("discardConfirm"),
    cancelLabel: t("discardCancel"),
  };
}
