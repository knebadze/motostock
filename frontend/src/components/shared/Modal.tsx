"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

const SIZE_CLASSES = {
  md: "max-w-md",
  xl: "max-w-2xl",
  "2xl": "max-w-4xl",
  "3xl": "max-w-6xl",
} as const;

// Open modals, innermost last — lets a modal open on top of another (e.g.
// an order's detail over a customer's order history). Without it, one
// Escape press closed every open modal at once (each had its own document
// keydown listener), and closing the inner one re-enabled page scrolling
// while the outer one was still open.
const openModalStack: symbol[] = [];

export type ModalDiscardGuard = {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
};

// Georgian defaults = the admin panel's copy (admin is KA-only and sits
// outside next-intl's provider, so no hook here) — storefront form modals
// pass translated labels (see useModalDiscardGuard).
const DEFAULT_DISCARD_GUARD: ModalDiscardGuard = {
  message: "შეყვანილი მონაცემები არ შეინახება. დავხუროთ ფანჯარა?",
  confirmLabel: "დახურვა შენახვის გარეშე",
  cancelLabel: "რედაქტირების გაგრძელება",
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  onClose,
  title,
  children,
  size = "md",
  closeLabel = "დახურვა",
  discardGuard = DEFAULT_DISCARD_GUARD,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: keyof typeof SIZE_CLASSES;
  // Georgian default matches the admin panel's untranslated copy —
  // storefront callers pass a next-intl-translated override.
  closeLabel?: string;
  // Backdrop click / Escape after the user typed, picked or toggled
  // anything inside the modal asks before closing, instead of silently
  // throwing the form away. The X button, the form's own Cancel and a
  // successful submit (callers' onClose) close directly — those are
  // deliberate. `false` turns the guard off.
  discardGuard?: ModalDiscardGuard | false;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // Unique per instance — a fixed id would be duplicated while two modals
  // are open, breaking aria-labelledby for the inner one.
  const titleId = useId();
  // Callers usually pass an inline onClose (a new function every render).
  // With onClose in the effect's deps, every keystroke in a form inside the
  // modal re-ran the effect — and its focus-the-dialog step stole focus from
  // the input being typed into. An effect event always sees the latest
  // onClose without being a dependency.
  // Set by any input/change inside the dialog (text, checkbox, file,
  // contenteditable) or a pick in the custom Select (role="option") —
  // generic, so all ~50 callers are covered without tracking form state.
  const dirtyRef = useRef(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [lastOpen, setLastOpen] = useState(open);
  if (lastOpen !== open) {
    setLastOpen(open);
    setConfirmingDiscard(false);
  }

  function requestDismiss() {
    if (discardGuard && dirtyRef.current) {
      setConfirmingDiscard(true);
      return;
    }
    onClose();
  }

  function markDirty() {
    dirtyRef.current = true;
  }

  const handleEscapeClose = useEffectEvent(() => {
    // Escape on the "discard?" prompt = keep editing.
    if (confirmingDiscard) {
      setConfirmingDiscard(false);
      return;
    }
    requestDismiss();
  });

  useEffect(() => {
    if (!open) return;

    // Remembers what had focus before the modal opened, so it can be
    // restored on close — without this, focus silently drops to <body>
    // and a keyboard user loses their place in the page. Focusing the
    // dialog itself (tabIndex=-1 below) both announces it to screen
    // readers and makes it the Tab-order anchor, so the very first Tab
    // press lands on the first real control inside.
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    dirtyRef.current = false;

    const stackToken = Symbol("modal");
    openModalStack.push(stackToken);

    function handleKeyDown(event: KeyboardEvent) {
      // Only the innermost open modal reacts to keys.
      if (openModalStack[openModalStack.length - 1] !== stackToken) return;
      if (event.key === "Escape") {
        handleEscapeClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      // Wraps Tab at the dialog's edges instead of letting it escape into
      // the (visually dimmed but otherwise still-focusable) page behind it.
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const index = openModalStack.indexOf(stackToken);
      if (index !== -1) openModalStack.splice(index, 1);
      if (openModalStack.length === 0) document.body.style.overflow = "";
      previouslyFocused.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-100 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={requestDismiss} aria-hidden />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onInputCapture={markDirty}
        onChangeCapture={markDirty}
        onClickCapture={(event) => {
          if ((event.target as HTMLElement).closest('[role="option"]')) markDirty();
        }}
        className={`relative flex max-h-[90vh] w-full flex-col rounded-2xl border border-border bg-card p-6 shadow-xl outline-none ${SIZE_CLASSES[size]}`}
      >
        <div className="mb-4 flex shrink-0 items-center justify-between">
          <h2 id={titleId} className="text-lg font-bold tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-5"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>

        {confirmingDiscard && discardGuard && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={discardGuard.message}
            className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-card/95 p-6"
          >
            <div className="max-w-sm text-center">
              <p className="text-sm font-medium">{discardGuard.message}</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setConfirmingDiscard(false)}
                  className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                >
                  {discardGuard.cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDiscard(false);
                    onClose();
                  }}
                  className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-destructive transition-colors hover:border-destructive"
                >
                  {discardGuard.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
