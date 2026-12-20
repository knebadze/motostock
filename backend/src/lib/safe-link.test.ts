import { describe, expect, it } from "vitest";
import { isSafeLink } from "./safe-link.js";

describe("isSafeLink", () => {
  it.each(["/shop?onSale=true", "/collections/alpinestars", "https://example.com/promo", "http://example.com"])(
    "accepts %s",
    (value) => expect(isSafeLink(value)).toBe(true),
  );

  it.each(["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "//evil.example", "/\\evil.example", "shop", "ftp://x.y"])(
    "rejects %s",
    (value) => expect(isSafeLink(value)).toBe(false),
  );
});
