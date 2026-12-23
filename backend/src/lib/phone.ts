import { z } from "zod";

// Shared by addresses.schema.ts (per-address contact phone), auth.schema.ts
// (registration — also the walk-in-customer auto-merge key, see
// auth.service.ts's register), and the walk-in-customer creation schema.
// Lenient on formatting (spaces, dashes, brackets, a leading +) but it must
// really be a phone number: only those characters, and 9-15 digits (E.164
// max). Used to be length-only, so any 9-20 characters ("<script>…",
// "aaaaaaaaa") were accepted on the public forms. Stored as typed — no
// normalization, so existing numbers (walk-in merge key) still match.
export const phoneField = z
  .string()
  .trim()
  .min(9, "ტელეფონის ნომერი არასწორია")
  .max(20, "ტელეფონის ნომერი არასწორია")
  .regex(/^\+?[\d\s\-()]+$/, "ტელეფონის ნომერი არასწორია")
  .refine((value) => {
    const digits = value.replace(/\D/g, "").length;
    return digits >= 9 && digits <= 15;
  }, "ტელეფონის ნომერი არასწორია")
  .openapi({ example: "+995555123456" });
