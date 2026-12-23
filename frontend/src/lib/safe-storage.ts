// localStorage that never throws. With cookies/site data blocked (Chrome
// "Block all cookies", some in-app webviews) merely touching
// window.localStorage throws a SecurityError; thrown inside a useEffect it
// reached the [locale]/error.tsx boundary and replaced EVERY storefront page
// with the error screen (CookieNotice/ChatWidget/ScrollToTopButton sit in the
// shared layout). Reads fall back to null, writes are silently dropped — the
// feature just doesn't remember across visits.
export function safeLocalStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeLocalStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked or full — nothing to persist to.
  }
}
