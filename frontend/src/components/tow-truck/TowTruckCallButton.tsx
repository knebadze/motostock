"use client";

import { useRef } from "react";
import { MobileActionBar } from "@/components/shared/MobileActionBar";
import { telHref } from "@/lib/format";

function PhoneIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2}>
      <path
        d="M5 4h3.5l1.7 4.3-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L20 15.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// The tow-truck page's big "call" button in the banner, plus a sticky
// bottom bar with the same call action on phones/tablets once the banner
// button has scrolled away (MobileActionBar — same as the product page's
// add-to-cart bar), so calling is always one tap away.
export function TowTruckCallButton({ phone, label }: { phone: string; label: string }) {
  const buttonRef = useRef<HTMLAnchorElement>(null);
  const href = telHref(phone);

  return (
    <>
      <a
        ref={buttonRef}
        href={href}
        className="inline-flex min-h-12 items-center gap-3 rounded-full bg-primary px-6 py-3 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover sm:text-xl"
      >
        <PhoneIcon className="size-6" />
        <span>
          {label} <span className="whitespace-nowrap">{phone}</span>
        </span>
      </a>
      <MobileActionBar targetRef={buttonRef}>
        <a
          href={href}
          className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-base font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          <PhoneIcon className="size-5" />
          <span>
            {label} <span className="whitespace-nowrap">{phone}</span>
          </span>
        </a>
      </MobileActionBar>
    </>
  );
}
