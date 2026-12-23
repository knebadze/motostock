import { z } from "zod";

// A boolean query-string flag. NOT z.coerce.boolean(): that's Boolean(value),
// so the literal text "false" (any non-empty string) became `true` —
// ?onSale=false returned only discounted items. Accepts true/false/1/0
// (strings, as a query string sends them, or real booleans); anything else
// is a 400 instead of a silent guess.
export const queryBoolean = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((value) => value === true || value === "true" || value === "1");
