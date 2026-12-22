// Google Analytics consent (Consent Mode v2). Shared by GoogleAnalytics.tsx
// (server — reads the stored choice in its inline init script, before
// gtag.js loads) and CookieNotice.tsx (client — records the choice and
// pushes a consent update). Inert while NEXT_PUBLIC_GA_MEASUREMENT_ID is
// unset: the site then sets only strictly necessary cookies and the notice
// stays a plain dismissible message.
export const GA_ENABLED = Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);

// localStorage, not a cookie — same reasoning as the plain notice's
// dismissal: no need to spend a cookie on remembering a cookie choice.
export const ANALYTICS_CONSENT_STORAGE_KEY = "motostock_analytics_consent";

export type AnalyticsConsent = "granted" | "denied";

type Gtag = (command: "consent", action: "update", params: Record<string, AnalyticsConsent>) => void;

// Google Analytics' own cookies (_ga, _ga_<id>) — removed on withdrawal so
// "reject" after an earlier "accept" really drops the identifier. Tried on
// the bare host and every parent domain (GA sets them on the top one).
function clearAnalyticsCookies() {
  const names = document.cookie
    .split(";")
    .map((part) => part.split("=")[0].trim())
    .filter((name) => name === "_ga" || name.startsWith("_ga_") || name === "_gid");
  const hostParts = window.location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < hostParts.length - 1; i += 1) domains.push(`; domain=.${hostParts.slice(i).join(".")}`);
  for (const name of names) {
    for (const domain of domains) document.cookie = `${name}=; path=/; max-age=0${domain}`;
  }
}

// The stored choice, or null if never answered (or storage is blocked).
export function readAnalyticsConsent(): AnalyticsConsent | null {
  try {
    const value = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function saveAnalyticsConsent(consent: AnalyticsConsent) {
  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, consent);
  } catch {
    // Storage blocked (private mode etc.) — the choice still applies to
    // this page view via the update below, it just won't be remembered.
  }
  (window as unknown as { gtag?: Gtag }).gtag?.("consent", "update", { analytics_storage: consent });
  if (consent === "denied") clearAnalyticsCookies();
}
