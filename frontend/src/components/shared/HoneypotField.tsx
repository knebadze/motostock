import type { FormEvent } from "react";

// Spam trap for the public request forms (call me back, workshop booking,
// special order, tow truck). Real visitors never see or fill this field;
// form-filling bots usually do, and the backend then quietly drops the
// submission (callback-requests.routes.ts's dropBotSubmission). Moved off
// screen rather than display:none — some bots skip hidden inputs.
export const HONEYPOT_FIELD_NAME = "website";

export function HoneypotField() {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px] top-auto size-px overflow-hidden">
      <label>
        Website
        <input type="text" name={HONEYPOT_FIELD_NAME} tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
}

// The trap's value at submit time ("" for a real visitor).
export function readHoneypot(event: FormEvent): string {
  // target, not currentTarget: React clears currentTarget once the handler
  // returns, and the forms read this after an await.
  const form = event.target as HTMLFormElement;
  const field = form.elements.namedItem(HONEYPOT_FIELD_NAME);
  return field instanceof HTMLInputElement ? field.value : "";
}
