"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Toggle } from "@/components/shared/Toggle";
import { COOKIE_NOTICE_DISMISSED_EVENT } from "@/components/shared/CookieNotice";
import { GA_ENABLED, readAnalyticsConsent, saveAnalyticsConsent } from "@/lib/analytics-consent";

// The /cookies page's settings card: necessary cookies are always on;
// analytics (Google Analytics) is a switch the visitor can turn on or off at
// any time. Saving answers the bottom banner too (CookieNotice listens for
// COOKIE_NOTICE_DISMISSED_EVENT), so it doesn't keep asking.
export function CookiePreferences() {
  const t = useTranslations("CookiePolicy");
  const [analytics, setAnalytics] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    // localStorage only exists in the browser — read after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnalytics(readAnalyticsConsent() === "granted");
  }, []);

  function save() {
    saveAnalyticsConsent(analytics ? "granted" : "denied");
    window.dispatchEvent(new Event(COOKIE_NOTICE_DISMISSED_EVENT));
    setSaved(true);
  }

  return (
    <div className="divide-y divide-border rounded-2xl border border-border bg-card">
      <div className="flex items-start justify-between gap-4 p-5">
        <div>
          <h3 className="font-semibold">{t("necessaryTitle")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("necessaryText")}</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
          {t("alwaysOn")}
        </span>
      </div>

      <div className="flex items-start justify-between gap-4 p-5">
        <div>
          <h3 className="font-semibold">{t("analyticsTitle")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {GA_ENABLED ? t("analyticsText") : t("analyticsDisabledText")}
          </p>
        </div>
        {GA_ENABLED && (
          <Toggle
            checked={analytics}
            onChange={(value) => {
              setAnalytics(value);
              setSaved(false);
            }}
            label={t("analyticsTitle")}
          />
        )}
      </div>

      {GA_ENABLED && (
        <div className="flex flex-wrap items-center gap-3 p-5">
          <button
            type="button"
            onClick={save}
            className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("saveButton")}
          </button>
          {saved && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("savedMessage")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
