// Mirrors the backend's lib/safe-link.ts: an admin-typed link must be a
// site path ("/shop") or an http(s) URL — never `javascript:`, `data:` or
// a protocol-relative "//host".
export function isSafeLink(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//") && !value.startsWith("/\\");
  return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(value);
}

export const UNSAFE_LINK_MESSAGE = "ბმული უნდა იწყებოდეს „/“-ით (საიტის გვერდი) ან https://-ით";
