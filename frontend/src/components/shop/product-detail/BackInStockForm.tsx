"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { HoneypotField, readHoneypot } from "@/components/shared/HoneypotField";
import { subscribeToStockNotification } from "@/lib/api/stock-notifications";
import { resolveApiErrorMessage } from "@/lib/api-errors";

// Shown under the buy row while the selected variant is out of stock: a
// "notify me" button that opens an email field. The backend emails the
// address once the variant has stock again (stock-notifications sweep).
// Keyed by variant id by the caller, so switching variants resets it.
export function BackInStockForm({ productVariantId }: { productVariantId: number }) {
  const t = useTranslations("Shop.backInStock");
  const tErrors = useTranslations("ApiErrors");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const website = readHoneypot(event);
    setStatus("saving");
    setError(null);
    try {
      await subscribeToStockNotification({ productVariantId, email: email.trim(), locale, website });
      setStatus("done");
    } catch (err) {
      setError(resolveApiErrorMessage(err, tErrors, t("error")));
      setStatus("idle");
    }
  }

  if (status === "done") {
    return (
      <p role="status" className="rounded-xl bg-green-500/10 px-4 py-3 text-sm font-medium text-success">
        {t("done", { email: email.trim() })}
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 self-start rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-text"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-4"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {t("button")}
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="relative flex flex-col gap-2 rounded-xl border border-border p-4">
      <label htmlFor={`back-in-stock-${productVariantId}`} className="text-sm font-medium text-foreground">
        {t("label")}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={`back-in-stock-${productVariantId}`}
          type="email"
          required
          autoFocus
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("placeholder")}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `back-in-stock-error-${productVariantId}` : undefined}
          className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={status === "saving"}
          className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
        >
          {status === "saving" ? t("saving") : t("submit")}
        </button>
      </div>
      <HoneypotField />
      {error && (
        <p id={`back-in-stock-error-${productVariantId}`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
    </form>
  );
}
