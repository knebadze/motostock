"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { subscribeToNewsletter } from "@/lib/api/newsletter";
import { resolveApiErrorMessage } from "@/lib/api-errors";

// Just the email field + button (and the "check your email" note once sent)
// — the footer's newsletter strip supplies the heading and pitch around it.
export function NewsletterSignupForm() {
  const t = useTranslations("Newsletter");
  const tErrors = useTranslations("ApiErrors");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      await subscribeToNewsletter(email);
      setSubscribed(true);
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, t("subscribeError")));
    } finally {
      setLoading(false);
    }
  }

  if (subscribed) {
    return (
      <p role="status" className="text-sm font-medium text-foreground">
        {t("checkYourEmail")}
      </p>
    );
  }

  // One pill: mail icon + borderless field + the button inside its right
  // end. Focus ring on the whole pill, so it still reads as one input.
  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full items-center gap-2 rounded-full border border-border bg-background p-1.5 pl-4 shadow-sm transition-colors focus-within:border-primary"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-5 shrink-0 text-muted-foreground"
        aria-hidden
      >
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m2 7 8.9 6.2a2 2 0 0 0 2.2 0L22 7" />
      </svg>
      <input
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder={t("emailPlaceholder")}
        aria-label={t("emailPlaceholder")}
        className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
      />
      <button
        type="submit"
        disabled={loading}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50 sm:px-5"
      >
        {loading ? t("subscribeSubmitting") : t("subscribeSubmit")}
        <span aria-hidden>→</span>
      </button>
    </form>
  );
}
