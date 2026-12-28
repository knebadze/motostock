"use client";

import { useEffect, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { GarageHeaderPanel, type HeaderGarage } from "@/components/garage/GarageHeaderPanel";
import { CART_COUNT_CHANGED_EVENT, WISHLIST_COUNT_CHANGED_EVENT } from "@/lib/badge-count-events";
import { BottomNavBadge, bottomNavTabClassName } from "./bottom-nav-tab";

const iconProps = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "size-6",
  "aria-hidden": true,
};

const closeIcon = (
  <svg {...iconProps}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// The header badge's count kept live by badge-count-events.ts (a mutation
// anywhere on the page) — same source as CartDropdown/CollectionDropdown.
function useLiveCount(eventName: string, initialCount: number): number {
  const [override, setOverride] = useState<number | null>(null);
  useEffect(() => {
    function handleChange(event: Event) {
      setOverride((event as CustomEvent<number>).detail);
    }
    window.addEventListener(eventName, handleChange);
    return () => window.removeEventListener(eventName, handleChange);
  }, [eventName]);
  return override ?? initialCount;
}

// App-style tab bar fixed to the bottom of the screen below lg (phones and
// tablets) — the header keeps only the logo + account there. Menu and search
// open the header's own full-screen panels (state owned by Header), the
// garage its panel upward from the bar; wishlist/cart go to their pages.
// Its height is published by globals.css (--mobile-bottom-nav-height, keyed
// on this element's id) for everything else fixed to the bottom.
export function MobileBottomNav({
  menuOpen,
  searchOpen,
  onToggleMenu,
  onToggleSearch,
  onClosePanels,
  menuButtonRef,
  garage,
  wishlistCount,
  cartCount,
}: {
  menuOpen: boolean;
  searchOpen: boolean;
  onToggleMenu: () => void;
  onToggleSearch: () => void;
  /** Closes the header's menu/search panels (tapping another tab). */
  onClosePanels: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  garage: HeaderGarage | null;
  wishlistCount: number;
  cartCount: number;
}) {
  const tHeader = useTranslations("Header");
  const tNav = useTranslations("Header.bottomNav");
  const tSearch = useTranslations("Search");
  const pathname = usePathname();
  const liveWishlistCount = useLiveCount(WISHLIST_COUNT_CHANGED_EVENT, wishlistCount);
  const liveCartCount = useLiveCount(CART_COUNT_CHANGED_EVENT, cartCount);
  const panelOpen = menuOpen || searchOpen;

  return (
    <nav
      id="mobile-bottom-nav"
      aria-label={tNav("label")}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:hidden"
    >
      <div className="mx-auto grid h-16 max-w-site grid-cols-5 items-center">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={onToggleMenu}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? tHeader("closeMenu") : tHeader("openMenu")}
          className={bottomNavTabClassName(menuOpen)}
        >
          {menuOpen ? (
            closeIcon
          ) : (
            <svg {...iconProps}>
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
          <span className="max-w-full truncate">{tNav("menu")}</span>
        </button>

        {garage ? (
          <GarageHeaderPanel garage={garage} variant="bottomNav" label={tNav("garage")} onOpen={onClosePanels} />
        ) : (
          <span />
        )}

        {/* Search — the bar's centre, highlighted like an app's main action. */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onToggleSearch}
            aria-expanded={searchOpen}
            aria-controls="mobile-search"
            aria-label={searchOpen ? tSearch("closeSearch") : tSearch("openSearch")}
            className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-colors hover:bg-primary-hover"
          >
            {searchOpen ? (
              closeIcon
            ) : (
              <svg {...iconProps}>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            )}
          </button>
        </div>

        <Link
          href="/wishlist"
          onClick={onClosePanels}
          aria-current={pathname === "/wishlist" ? "page" : undefined}
          className={bottomNavTabClassName(!panelOpen && pathname === "/wishlist")}
        >
          <span className="relative">
            <svg {...iconProps}>
              <path d="M12 21s-6.7-4.35-9.33-8.2C1.02 10.6 1.6 7.2 4.3 5.6c2.2-1.3 4.9-.8 6.3 1.1l1.4 1.9 1.4-1.9c1.4-1.9 4.1-2.4 6.3-1.1 2.7 1.6 3.28 5 1.63 7.2C18.7 16.65 12 21 12 21Z" />
            </svg>
            <BottomNavBadge count={liveWishlistCount} />
          </span>
          <span className="max-w-full truncate">{tHeader("wishlist")}</span>
        </Link>

        <Link
          href="/cart"
          onClick={onClosePanels}
          aria-current={pathname === "/cart" ? "page" : undefined}
          className={bottomNavTabClassName(!panelOpen && pathname === "/cart")}
        >
          <span className="relative">
            <svg {...iconProps}>
              <path d="M6 6h15l-1.5 9h-12z" />
              <path d="M6 6 5 3H2" />
              <circle cx="9" cy="20" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="18" cy="20" r="1.5" fill="currentColor" stroke="none" />
            </svg>
            <BottomNavBadge count={liveCartCount} />
          </span>
          <span className="max-w-full truncate">{tHeader("cart")}</span>
        </Link>
      </div>
    </nav>
  );
}
