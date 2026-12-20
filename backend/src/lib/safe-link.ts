import { z } from "zod";

// An admin-typed link that ends up in a storefront href (hero slide button,
// special offer): a site-relative path ("/shop?onSale=true") or an
// absolute http(s) URL. Anything else — `javascript:`, `data:`, a
// protocol-relative "//evil.example" — is rejected, so a mistyped or
// malicious value can never become a script URL on the homepage.
export function isSafeLink(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//") && !value.startsWith("/\\");
  return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(value);
}

export const safeLinkSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || isSafeLink(value), {
    message: "ბმული უნდა იწყებოდეს „/“-ით (საიტის გვერდი) ან https://-ით",
  });
