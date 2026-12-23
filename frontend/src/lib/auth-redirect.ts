import { routing } from "@/i18n/routing";

// The ?redirect= param on /login and /register is attacker-controlled (a
// crafted /login?redirect=... link) — only a same-site relative path is
// accepted, to avoid an open redirect after a successful login. A single
// leading slash, NOT "//host" or "/\host" (browsers treat a backslash like a
// slash, so both are protocol-relative = another site), and no control
// characters. The backend's OAuth flow applies the same rule
// (oauth.controller.ts's isSafeRedirectPath) before carrying it through the
// provider round-trip.
export function isSafeRedirectPath(value: string | null | undefined): value is string {
  if (!value || value.length > 512) return false;
  if (!value.startsWith("/") || value[1] === "/" || value[1] === "\\") return false;
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (char === "\\" || code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

// The result is handed to next-intl's router/redirect, which ALWAYS adds
// the current locale prefix — so a value that already carries one
// ("/ka/account/orders", e.g. from an older link or window.location) would
// become "/ka/ka/account/orders" and 404. A leading locale segment is
// stripped here so both forms land on the right page.
export function resolveRedirectTarget(value: string | null | undefined): string {
  if (!isSafeRedirectPath(value)) return "/account";
  return stripLocalePrefix(value);
}

function stripLocalePrefix(path: string): string {
  const match = /^\/([^/?#]+)(.*)$/.exec(path);
  if (!match || !routing.locales.includes(match[1] as (typeof routing.locales)[number])) return path;
  const rest = match[2];
  if (rest === "" || rest.startsWith("?") || rest.startsWith("#")) return `/${rest}`;
  return rest;
}
