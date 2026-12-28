"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/shared/LanguageSwitcher";
import { GarageHeaderPanel, type HeaderGarage } from "@/components/garage/GarageHeaderPanel";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import { WishlistDropdown } from "@/components/shared/WishlistDropdown";
import { CompareDropdown } from "@/components/shared/CompareDropdown";
import { CartDropdown } from "@/components/shared/CartDropdown";
import { HeaderSearch } from "@/components/shared/HeaderSearch";
import { Logo } from "@/components/shared/Logo";
import { MobileBottomNav } from "@/components/shared/MobileBottomNav";
import { usePopoverMenu } from "@/components/shared/usePopoverMenu";
import { facebookIcon, instagramIcon, tiktokIcon, youtubeIcon } from "@/components/shared/social-icons";
import { logoutUser, type User } from "@/lib/api/auth";
import { resolveMediaUrl } from "@/lib/api/client";
import { setKnownAuthState } from "@/lib/api/auth-state";
import { setKnownGuestFeatureStatus } from "@/lib/api/guest-feature-state";
import { COMPARE_COUNT_CHANGED_EVENT, WISHLIST_COUNT_CHANGED_EVENT, setKnownCount } from "@/lib/badge-count-events";
import type { GuestFeatureStatus } from "@/lib/api/server";
import { formatShortName, telHref } from "@/lib/format";
import type { HeaderCategory } from "@/lib/api/categories";

import type { CompanyInfo } from "@/lib/api/company-info";

const MEGA_MENU_CLOSE_DELAY_MS = 150;
// A top-level category with more direct children than this (e.g.
// "ნაწილები") gets the two-pane mega menu — its children as a
// list on the left, the hovered one's own children on the right — instead
// of every group laid out at once, which grew too tall to fit on screen.
const SPLIT_MEGA_MENU_MIN_CHILDREN = 10;

// Kept in brand color (independent of the surrounding link's muted/hover
// text color) so they read as small badges against the label text instead
// of blending into it.
const phoneIcon = (
  <span className="text-primary-text">
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .3 2 .7 2.9a2 2 0 0 1-.4 2.1L8 10a16 16 0 0 0 6 6l1.3-1.4a2 2 0 0 1 2.1-.4c.9.4 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  </span>
);

const locationPinIcon = (
  <span className="text-primary-text">
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  </span>
);

type MegaMenuGroup = {
  heading: HeaderCategory | null;
  items: HeaderCategory[];
};

// A top-level category's mega-menu columns (RevZilla-style): its direct
// leaf children together in one list (headed by the category itself), then
// one column per child that has children of its own, listing those.
function buildMegaMenuGroups(root: HeaderCategory, childrenOf: (id: number) => HeaderCategory[]): MegaMenuGroup[] {
  const children = childrenOf(root.id);
  const leaves = children.filter((child) => childrenOf(child.id).length === 0);
  const groups = children
    .filter((child) => childrenOf(child.id).length > 0)
    .map((child) => ({ heading: child, items: childrenOf(child.id) }));
  return leaves.length > 0 ? [{ heading: null, items: leaves }, ...groups] : groups;
}

const garageIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-7 shrink-0"
    aria-hidden
  >
    <path d="M3 21V9l9-5 9 5v12" />
    <path d="M7 21v-9h10v9" />
    <path d="M7 15h10M7 18h10" />
  </svg>
);

const chevronRightIcon = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-4 shrink-0 text-muted-foreground"
    aria-hidden
  >
    <path d="m9 18 6-6-6-6" />
  </svg>
);

// The highlighted collection link's background when the admin set none.
const DEFAULT_PROMO_COLOR = "#d62828";

export function Header({
  user = null,
  categories = [],
  companyInfo = null,
  wishlistCount = 0,
  compareCount = 0,
  cartCount = 0,
  guestFeatureStatus = { guestWishlistEnabled: false, guestCartEnabled: false },
  garage = null,
  promoLink = null,
}: {
  // The admin's highlighted collection link ("შავი პარასკევი") — a
  // collection marked "show in header", only while it's live.
  promoLink?: { href: string; label: string; color: string | null } | null;
  // The visitor's garage (account or cookie) for the "ჩემი გარაჟი" panel.
  garage?: HeaderGarage | null;
  user?: User | null;
  /** Full category tree (all depths) — the header derives top-level nav items and their children itself. */
  categories?: HeaderCategory[];
  companyInfo?: CompanyInfo | null;
  wishlistCount?: number;
  compareCount?: number;
  cartCount?: number;
  guestFeatureStatus?: GuestFeatureStatus;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const tHeader = useTranslations("Header");
  const tFooter = useTranslations("Footer");
  const [isOpen, setIsOpen] = useState(false);
  // Mobile search panel (below lg — desktop has the search box inline in the logo row).
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const {
    open: accountMenuOpen,
    setOpen: setAccountMenuOpen,
    containerRef: accountMenuRef,
    triggerRef: accountMenuTriggerRef,
  } = usePopoverMenu({ arrowNav: true });
  const [activeCategoryId, setActiveCategoryId] = useState<number | null>(null);
  // Two-pane mega menu: which of the open category's children is shown on
  // the right (null = its first child).
  const [activeMegaGroupId, setActiveMegaGroupId] = useState<number | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Mobile menu drill-down: the stack of category ids the visitor has
  // tapped into (empty = the main menu). Reset whenever the menu is opened.
  const [mobileCategoryPath, setMobileCategoryPath] = useState<number[]>([]);
  // Which way the last drill-down step went — picks the slide direction of
  // the panel that just mounted ("none" right after opening the menu).
  const [mobileSlideDirection, setMobileSlideDirection] = useState<"forward" | "back" | "none">("none");
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // Where the header ends on screen when a mobile panel (menu/search) opens —
  // the panels fill from there down to MobileBottomNav. Measured, not fixed:
  // the utility strip above the header scrolls away, so it varies.
  const [mobilePanelTop, setMobilePanelTop] = useState(0);
  const mobilePanelStyle = {
    height: `calc(100dvh - ${mobilePanelTop}px - var(--mobile-bottom-nav-height, 0px))`,
  };

  // The mobile category bar is hidden while the menu is open (the menu
  // lists the categories itself) — so the panel's top depends on whether the
  // bar will be showing once it opens. Its height is remembered from the
  // last time it was visible (0 while hidden).
  const categoryBarRef = useRef<HTMLElement>(null);
  const categoryBarHeightRef = useRef(0);

  function measureMobilePanelTop(categoryBarShownAfter: boolean) {
    const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 0;
    const barHeight = categoryBarRef.current?.offsetHeight ?? 0;
    if (barHeight > 0) categoryBarHeightRef.current = barHeight;
    const logoRowBottom = headerBottom - barHeight;
    setMobilePanelTop(logoRowBottom + (categoryBarShownAfter ? categoryBarHeightRef.current : 0));
  }

  function closeMobilePanels() {
    setIsOpen(false);
    setMobileSearchOpen(false);
  }

  // Records this page's own SSR-resolved auth state for client.ts's 401
  // interceptor (see auth-state.ts) — every guest page mounts this exactly
  // once per navigation/refresh with a fresh `user` prop. Same treatment for
  // guestFeatureStatus (see guest-feature-state.ts), so WishlistButton/
  // AddToCartButton elsewhere on the page can skip their status check
  // instead of always firing it and relying on a 401. And the badge counts
  // (see badge-count-events.ts), so grids skip their wishlist/compare status
  // check when that collection is empty.
  useEffect(() => {
    setKnownAuthState(user != null);
    setKnownGuestFeatureStatus(guestFeatureStatus);
    setKnownCount(WISHLIST_COUNT_CHANGED_EVENT, wishlistCount);
    setKnownCount(COMPARE_COUNT_CHANGED_EVENT, compareCount);
  }, [user, guestFeatureStatus, wishlistCount, compareCount]);

  const childrenByParent = new Map<number | null, HeaderCategory[]>();
  for (const category of categories) {
    const siblings = childrenByParent.get(category.parentId) ?? [];
    siblings.push(category);
    childrenByParent.set(category.parentId, siblings);
  }
  const childrenOf = (id: number | null) => childrenByParent.get(id) ?? [];
  const topLevelCategories = childrenOf(null);
  const socialLinks = [
    { href: companyInfo?.facebookUrl, icon: facebookIcon, label: "Facebook" },
    {
      href: companyInfo?.instagramUrl,
      icon: instagramIcon,
      label: "Instagram",
    },
    { href: companyInfo?.youtubeUrl, icon: youtubeIcon, label: "YouTube" },
    { href: companyInfo?.tiktokUrl, icon: tiktokIcon, label: "TikTok" },
  ].filter((social): social is { href: string; icon: typeof facebookIcon; label: string } => Boolean(social.href));
  // Icon-only "where we are" link — the contact page's map, or just the
  // page when no coordinates are set (the map only renders with them).
  const locationHref =
    companyInfo?.latitude != null && companyInfo?.longitude != null ? "/contact#map" : "/contact";
  const activeCategory = categories.find((category) => category.id === activeCategoryId) ?? null;
  const megaMenuGroups = activeCategory ? buildMegaMenuGroups(activeCategory, childrenOf) : [];
  const activeCategoryChildren = activeCategory ? childrenOf(activeCategory.id) : [];
  const isSplitMegaMenu = activeCategoryChildren.length > SPLIT_MEGA_MENU_MIN_CHILDREN;
  const activeMegaGroup = isSplitMegaMenu
    ? (activeCategoryChildren.find((child) => child.id === activeMegaGroupId) ?? activeCategoryChildren[0])
    : null;
  const mobileCategory =
    mobileCategoryPath.length > 0
      ? (categories.find((category) => category.id === mobileCategoryPath[mobileCategoryPath.length - 1]) ?? null)
      : null;
  const mobileParentCategory =
    mobileCategoryPath.length > 1
      ? (categories.find((category) => category.id === mobileCategoryPath[mobileCategoryPath.length - 2]) ?? null)
      : null;

  function drillIntoMobileCategory(categoryId: number) {
    setMobileCategoryPath((path) => [...path, categoryId]);
    setMobileSlideDirection("forward");
    mobileScrollRef.current?.scrollTo({ top: 0 });
  }

  function drillOutOfMobileCategory() {
    setMobileCategoryPath((path) => path.slice(0, -1));
    setMobileSlideDirection("back");
    mobileScrollRef.current?.scrollTo({ top: 0 });
  }

  // Keyboard access to the mega menu (it's rendered after the category bar,
  // so Tab from a category goes to the next category, not into its panel):
  // ArrowDown on a category opens it and moves focus to its first link;
  // Escape closes it and returns focus to the category; focus leaving both
  // the bar and the panel closes it.
  const megaNavRef = useRef<HTMLElement>(null);
  const megaPanelRef = useRef<HTMLDivElement>(null);
  const megaTriggerRefs = useRef(new Map<number, HTMLAnchorElement>());
  // Set while focus is sent back to a category on Escape, so its onFocus
  // doesn't immediately reopen the menu.
  const suppressFocusOpenRef = useRef(false);

  function focusFirstMegaMenuLink() {
    requestAnimationFrame(() => megaPanelRef.current?.querySelector<HTMLElement>("a")?.focus());
  }

  function handleMegaMenuBlur(event: React.FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next && (megaNavRef.current?.contains(next) || megaPanelRef.current?.contains(next))) return;
    setActiveCategoryId(null);
  }

  function cancelMegaMenuClose() {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }

  function openMegaMenu(categoryId: number) {
    cancelMegaMenuClose();
    if (categoryId !== activeCategoryId) setActiveMegaGroupId(null);
    setActiveCategoryId(categoryId);
  }

  function scheduleMegaMenuClose() {
    cancelMegaMenuClose();
    closeTimeoutRef.current = setTimeout(() => setActiveCategoryId(null), MEGA_MENU_CLOSE_DELAY_MS);
  }

  useEffect(() => cancelMegaMenuClose, []);

  useEffect(() => {
    if (activeCategoryId === null) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (megaPanelRef.current?.contains(document.activeElement) && activeCategoryId !== null) {
        suppressFocusOpenRef.current = true;
        megaTriggerRefs.current.get(activeCategoryId)?.focus();
      }
      setActiveCategoryId(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeCategoryId]);

  useEffect(() => {
    document.body.style.overflow = isOpen || mobileSearchOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen, mobileSearchOpen]);

  // Mobile menu = a modal overlay: while open, Tab cycles only through the
  // menu button + the menu itself (it used to wander into the page hidden
  // behind it), and Escape closes it, returning focus to the menu button.
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        mobileMenuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !mobileNavRef.current || !mobileMenuButtonRef.current) return;
      // Only while the menu is actually shown (it's lg:hidden — a desktop
      // resize with isOpen still true must not trap anything).
      if (mobileNavRef.current.offsetParent === null) return;
      const focusable = [
        mobileMenuButtonRef.current,
        ...mobileNavRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active != null && focusable.includes(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  async function handleLogout() {
    setAccountMenuOpen(false);
    setIsOpen(false);
    try {
      await logoutUser();
      router.push("/");
      router.refresh();
    } catch {
      toast.error(tHeader("logoutError"));
    }
  }

  return (
    <>
      {/* Mobile utility strip (below lg; desktop has its own row inside the
          header): phone + language/theme. Outside the sticky header, so it
          scrolls away with the page and only the logo row + category bar
          stay pinned. z above the header so the language dropdown isn't
          drawn under it. */}
      <div className="relative z-[51] border-b border-border bg-muted/40 lg:hidden">
        <div className="mx-auto flex h-9 max-w-site items-center justify-between gap-3 px-3 text-xs text-muted-foreground sm:px-6">
          {companyInfo?.phone ? (
            <a
              href={telHref(companyInfo.phone)}
              className="flex items-center gap-1.5 transition-colors hover:text-primary-text"
            >
              {phoneIcon}
              {companyInfo.phone}
            </a>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <LanguageSwitcher compact />
            <span className="h-3.5 w-px bg-border" aria-hidden />
            <ThemeToggle compact />
          </div>
        </div>
      </div>

      <header ref={headerRef} className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur">
        <div className="hidden border-b border-border bg-muted/40 lg:block">
          <div className="mx-auto flex h-10 max-w-site items-center justify-between px-6 text-xs text-muted-foreground lg:px-8">
            <div className="flex items-center gap-4">
              {companyInfo?.phone && (
                <a
                  href={telHref(companyInfo.phone)}
                  className="flex items-center gap-1.5 transition-colors hover:text-primary-text"
                >
                  {phoneIcon}
                  {companyInfo.phone}
                </a>
              )}
              <Link
                href={locationHref}
                aria-label={tFooter("locationLabel")}
                title={tFooter("locationLabel")}
                className="flex items-center transition-opacity hover:opacity-70"
              >
                {locationPinIcon}
              </Link>
              {socialLinks.length > 0 && (
                <>
                  <span className="h-3.5 w-px bg-border" aria-hidden />
                  <div className="flex items-center gap-3">
                    {socialLinks.map((social) => (
                      <a
                        key={social.label}
                        href={social.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.label}
                        className="text-primary-text transition-opacity hover:opacity-70 [&>svg]:size-4"
                      >
                        {social.icon}
                      </a>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="flex items-center gap-3">
              <nav className="flex items-center gap-4">
                <Link href="/about" className="transition-colors hover:text-primary-text">
                  {tFooter("aboutUs")}
                </Link>
                <Link href="/contact" className="transition-colors hover:text-primary-text">
                  {tFooter("contactTitle")}
                </Link>
                {/* Only these two up here — every other info page (vacancies,
                    full catalog, FAQ, shipping, legal) lives in the footer. */}
              </nav>
              <span className="h-3.5 w-px bg-border" aria-hidden />
              <LanguageSwitcher compact />
              <span className="h-3.5 w-px bg-border" aria-hidden />
              <ThemeToggle compact />
            </div>
          </div>
        </div>

        <div className="mx-auto flex h-16 max-w-site items-center justify-between px-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            onClick={closeMobilePanels}
            className="flex items-center"
          >
            <Logo className="h-8 w-auto sm:h-9" padding="px-3 py-1 sm:px-4" />
          </Link>

          {/* Global search (desktop) — right of the logo. Below lg it's the
              search button + panel instead (see mobileSearchOpen). */}
          <div className="mx-6 hidden max-w-xl flex-1 lg:block xl:mx-10">
            <HeaderSearch />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3">
            {/* Below lg these live in MobileBottomNav (menu, search, garage,
                wishlist, cart); the top row keeps the logo + account only. */}
            <div className="hidden items-center gap-3 lg:flex">
              {garage && <GarageHeaderPanel garage={garage} />}
              <WishlistDropdown initialCount={wishlistCount} />
              <CompareDropdown initialCount={compareCount} />
              <CartDropdown initialCount={cartCount} />
            </div>

            {user ? (
              <>
                {/* Below lg: a plain link to the account (the menu has logout). */}
                {user.role === "ADMIN" || user.role === "OPERATOR" ? (
                  <NextLink
                    href="/admin"
                    aria-label={tHeader("adminPanel")}
                    title={tHeader("adminPanel")}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground sm:size-10 lg:hidden"
                  >
                    {user.name.charAt(0).toUpperCase()}
                  </NextLink>
                ) : (
                  <Link
                    href="/account"
                    aria-label={tHeader("myAccount")}
                    title={tHeader("myAccount")}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground sm:size-10 lg:hidden"
                  >
                    {user.name.charAt(0).toUpperCase()}
                  </Link>
                )}
                <div ref={accountMenuRef} className="relative hidden lg:block">
                  <button
                    ref={accountMenuTriggerRef}
                    type="button"
                    onClick={() => setAccountMenuOpen((open) => !open)}
                    aria-haspopup="menu"
                    aria-expanded={accountMenuOpen}
                    className="flex items-center gap-2 rounded-full border border-border py-1.5 pl-1.5 pr-3 text-sm font-medium text-foreground transition-colors hover:border-primary"
                  >
                    <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {user.name.charAt(0).toUpperCase()}
                    </span>
                    {/* Capped: at lg the row also holds search + the booking button. */}
                    <span className="max-w-32 truncate">{formatShortName(user.name)}</span>
                  </button>

                  {accountMenuOpen && (
                    <ul
                      role="menu"
                      className="absolute right-0 top-12 z-50 w-48 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-lg"
                    >
                      <li>
                        {user.role === "ADMIN" || user.role === "OPERATOR" ? (
                          // /admin isn't locale-routed (see proxy.ts's own comment on this) —
                          // a logged-in admin's (or operator's — same reasoning, a
                          // limited staff role, not a customer) "account" is the
                          // admin panel, not the customer-facing /account area
                          // (which also hard-gates on emailVerified, a check that
                          // never applies to how these accounts are provisioned).
                          // Plain next/link, not the i18n-aware `Link` above, since
                          // that one only knows how to prefix locale-routed paths.
                          <NextLink
                            href="/admin"
                            onClick={() => setAccountMenuOpen(false)}
                            role="menuitem"
                            className="block px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                          >
                            {tHeader("adminPanel")}
                          </NextLink>
                        ) : (
                          <Link
                            href="/account"
                            onClick={() => setAccountMenuOpen(false)}
                            role="menuitem"
                            className="block px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                          >
                            {tHeader("myAccount")}
                          </Link>
                        )}
                      </li>
                      <li className="border-t border-border">
                        <button
                          type="button"
                          onClick={handleLogout}
                          role="menuitem"
                          className="block w-full px-4 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                        >
                          {tHeader("logout")}
                        </button>
                      </li>
                    </ul>
                  )}
                </div>
              </>
            ) : (
              // One icon-only "My account" entry for guests, styled like the
              // cart/wishlist buttons next to it — the login page links on to
              // registration, so a separate sign-up button isn't needed.
              <Link
                href="/login"
                aria-label={tHeader("myAccount")}
                title={tHeader("myAccount")}
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:border-primary hover:text-primary-text sm:size-10"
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
                  aria-hidden
                >
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21a8 8 0 0 1 16 0" />
                </svg>
              </Link>
            )}

            {/* Workshop booking — opens the /service page's booking form
                (one form for both entry points). Mobile: top of the menu. */}
            <Link
              href="/service#booking"
              className="hidden shrink-0 items-center rounded-full bg-primary px-5 py-2.5 text-sm font-bold whitespace-nowrap text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover lg:inline-flex"
            >
              {tHeader("bookService")}
            </Link>

          </div>
        </div>

        {/* Category bar (mobile/tablet) — top-level categories in one
            horizontally scrolling row under the logo (the full tree is in
            the menu). The highlighted collection link comes first so it's
            seen without scrolling. */}
        <nav
          ref={categoryBarRef}
          aria-label={tHeader("categoryBar")}
          className={`border-t border-border lg:hidden ${isOpen ? "hidden" : ""}`}
        >
          <ul className="mx-auto flex h-11 max-w-site items-stretch gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
            {promoLink && (
              <li className="flex shrink-0 items-center pr-1">
                <Link
                  href={promoLink.href}
                  onClick={closeMobilePanels}
                  className="whitespace-nowrap rounded-full px-3.5 py-1 text-sm font-bold text-white shadow-sm"
                  style={{ backgroundColor: promoLink.color ?? DEFAULT_PROMO_COLOR }}
                >
                  {promoLink.label}
                </Link>
              </li>
            )}
            {[
              ...topLevelCategories.map((category) => ({
                key: category.id,
                href: `/${category.slug}`,
                label: category.name,
              })),
              { key: "service", href: "/service", label: tFooter("serviceTitle") },
            ].map((item) => (
              <li key={item.key} className="shrink-0">
                <Link
                  href={item.href}
                  onClick={closeMobilePanels}
                  aria-current={pathname === item.href ? "page" : undefined}
                  className={`flex h-full items-center whitespace-nowrap border-b-2 px-3 text-sm font-semibold transition-colors ${
                    pathname === item.href
                      ? "border-primary text-primary-text"
                      : "border-transparent text-foreground hover:text-primary-text"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Category bar (desktop) — its own full-width row under the logo row
            (RevZilla-style), opening a full-width mega menu on hover/focus. */}
        <nav
          ref={megaNavRef}
          onMouseLeave={scheduleMegaMenuClose}
          onBlur={handleMegaMenuBlur}
          className="hidden border-t border-border lg:block"
        >
          <span id="mega-menu-hint" className="sr-only">
            {tHeader("megaMenuHint")}
          </span>
          <div className="mx-auto flex max-w-site items-stretch justify-center gap-1 px-6 lg:px-8">
            {topLevelCategories.map((category) => {
              const href = `/${category.slug}`;
              const hasChildren = childrenOf(category.id).length > 0;
              const isOpenNow = activeCategoryId === category.id;
              const isActive = pathname === href;
              return (
                <div
                  key={category.id}
                  onMouseEnter={() => (hasChildren ? openMegaMenu(category.id) : scheduleMegaMenuClose())}
                >
                  <Link
                    ref={(element) => {
                      if (element) megaTriggerRefs.current.set(category.id, element);
                      else megaTriggerRefs.current.delete(category.id);
                    }}
                    href={href}
                    onClick={() => setActiveCategoryId(null)}
                    onFocus={() => {
                      if (suppressFocusOpenRef.current) {
                        suppressFocusOpenRef.current = false;
                        return;
                      }
                      if (hasChildren) openMegaMenu(category.id);
                    }}
                    onKeyDown={(event) => {
                      if (!hasChildren || event.key !== "ArrowDown") return;
                      event.preventDefault();
                      openMegaMenu(category.id);
                      focusFirstMegaMenuLink();
                    }}
                    aria-expanded={hasChildren ? isOpenNow : undefined}
                    aria-controls={hasChildren && isOpenNow ? "mega-menu-panel" : undefined}
                    aria-describedby={hasChildren ? "mega-menu-hint" : undefined}
                    className={`flex h-11 items-center gap-1 border-b-2 px-3 text-sm font-semibold transition-colors ${
                      isOpenNow || isActive
                        ? "border-primary text-primary-text"
                        : "border-transparent text-foreground hover:text-primary-text"
                    }`}
                  >
                    {category.name}
                    {hasChildren && (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`size-3.5 transition-transform ${isOpenNow ? "rotate-180" : ""}`}
                        aria-hidden
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    )}
                  </Link>
                </div>
              );
            })}
            {/* Workshop — last item of the category row, no dropdown. */}
            <div onMouseEnter={scheduleMegaMenuClose}>
              <Link
                href="/service"
                onFocus={scheduleMegaMenuClose}
                className={`flex h-11 items-center border-b-2 px-3 text-sm font-semibold transition-colors ${
                  pathname === "/service"
                    ? "border-primary text-primary-text"
                    : "border-transparent text-foreground hover:text-primary-text"
                }`}
              >
                {tFooter("serviceTitle")}
              </Link>
            </div>
            {promoLink && (
              <div onMouseEnter={scheduleMegaMenuClose} className="flex items-center pl-2">
                <Link
                  href={promoLink.href}
                  onFocus={scheduleMegaMenuClose}
                  className="rounded-full px-4 py-1.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-90"
                  style={{ backgroundColor: promoLink.color ?? DEFAULT_PROMO_COLOR }}
                >
                  {promoLink.label}
                </Link>
              </div>
            )}
          </div>
        </nav>

        {activeCategory && megaMenuGroups.length > 0 && (
          <div
            id="mega-menu-panel"
            ref={megaPanelRef}
            onMouseEnter={cancelMegaMenuClose}
            onMouseLeave={scheduleMegaMenuClose}
            onBlur={handleMegaMenuBlur}
            className="absolute inset-x-0 top-full hidden max-h-[calc(100dvh-9.5rem)] overflow-y-auto border-b border-border bg-background shadow-xl lg:block"
          >
            <div className="mx-auto flex max-w-site gap-10 px-6 py-8 lg:px-8">
              <div className="min-w-0 flex-1">
                <div className="mb-6 flex items-baseline justify-between gap-4 border-b border-border pb-3">
                  <p className="text-lg font-bold tracking-tight text-foreground">{activeCategory.name}</p>
                  <Link
                    href={`/${activeCategory.slug}`}
                    onClick={() => setActiveCategoryId(null)}
                    className="text-sm font-semibold text-primary-text hover:underline"
                  >
                    {tHeader("viewAll")} →
                  </Link>
                </div>

                {isSplitMegaMenu && activeMegaGroup ? (
                  <div className="flex gap-8">
                    <ul className="flex w-72 shrink-0 flex-col gap-0.5 border-r border-border pr-6">
                      {activeCategoryChildren.map((child) => {
                        const isSelected = child.id === activeMegaGroup.id;
                        return (
                          <li key={child.id}>
                            <Link
                              href={`/${child.slug}`}
                              onClick={() => setActiveCategoryId(null)}
                              onMouseEnter={() => setActiveMegaGroupId(child.id)}
                              onFocus={() => setActiveMegaGroupId(child.id)}
                              aria-current={isSelected ? "true" : undefined}
                              className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                                isSelected
                                  ? "bg-primary/70 font-semibold text-primary-foreground [&_svg]:text-current"
                                  : "text-foreground hover:bg-muted"
                              }`}
                            >
                              <span className="min-w-0">{child.name}</span>
                              {childrenOf(child.id).length > 0 && chevronRightIcon}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2.5 text-base font-bold text-foreground">
                        <span className="h-5 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
                        {activeMegaGroup.name}
                      </p>
                      {childrenOf(activeMegaGroup.id).length > 0 && (
                        <ul className="mt-5 grid grid-cols-2 gap-x-10 gap-y-3">
                          {childrenOf(activeMegaGroup.id).map((item) => (
                            <li key={item.id}>
                              <Link
                                href={`/${item.slug}`}
                                onClick={() => setActiveCategoryId(null)}
                                className="text-sm text-muted-foreground transition-colors hover:text-primary-text"
                              >
                                {item.name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      <Link
                        href={`/${activeMegaGroup.slug}`}
                        onClick={() => setActiveCategoryId(null)}
                        className="mt-7 inline-block text-sm font-bold text-foreground transition-colors hover:text-primary-text"
                      >
                        {tHeader("groupViewAll")} →
                      </Link>

                      {/* Garage prompt — compatible parts are filtered by the
                          visitor's vehicles (guests land on login first). */}
                      <Link
                        href="/garage"
                        onClick={() => setActiveCategoryId(null)}
                        className="mt-6 flex flex-col gap-3 rounded-2xl bg-muted p-6 transition-colors hover:bg-border/60"
                      >
                        <span className="flex items-center gap-3 text-sm font-bold text-foreground">
                          {garageIcon}
                          {tHeader("garageCardTitle")}
                        </span>
                        <span className="text-sm text-foreground">{tHeader("garageCardText")}</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  // Groups flow top-to-bottom through up to 4 columns; a
                  // category with a single list (only leaf children) spreads
                  // that list over 3 columns instead.
                  <div
                    className="gap-x-10"
                    style={{
                      columnCount: megaMenuGroups.length === 1 ? 1 : Math.min(megaMenuGroups.length, 4),
                    }}
                  >
                    {megaMenuGroups.map((group) => {
                      const heading = group.heading ?? activeCategory;
                      return (
                        <div key={heading.id} className="mb-7 break-inside-avoid">
                          <Link
                            href={`/${heading.slug}`}
                            onClick={() => setActiveCategoryId(null)}
                            className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground transition-colors hover:text-primary-text"
                          >
                            <span className="h-4 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
                            {heading.name}
                          </Link>
                          <ul
                            className={`flex flex-col gap-1.5 ${megaMenuGroups.length === 1 ? "columns-3 gap-x-10 [&>li]:mb-1.5 [&>li]:break-inside-avoid" : ""}`}
                            style={megaMenuGroups.length === 1 ? { display: "block" } : undefined}
                          >
                            {group.items.map((item) => {
                              // The menu stops at this level (category → group →
                              // item): anything deeper (e.g. the sensor types under
                              // "სენსორები") is picked on that category's page via
                              // its subcategory filter, not listed here.
                              return (
                                <li key={item.id}>
                                  <Link
                                    href={`/${item.slug}`}
                                    onClick={() => setActiveCategoryId(null)}
                                    className="text-sm text-muted-foreground transition-colors hover:text-primary-text"
                                  >
                                    {item.name}
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Promo tile — the category's menu image (Category.menuImageUrl,
                  falling back to its regular image) with a "view all" CTA. */}
              <Link
                href={`/${activeCategory.slug}`}
                onClick={() => setActiveCategoryId(null)}
                className="group relative hidden min-h-64 w-64 shrink-0 self-start overflow-hidden rounded-2xl bg-muted xl:block"
              >
                {resolveMediaUrl(activeCategory.menuImageUrl ?? activeCategory.imageUrl) && (
                  <Image
                    src={resolveMediaUrl(activeCategory.menuImageUrl ?? activeCategory.imageUrl)!}
                    alt={activeCategory.name}
                    fill
                    sizes="256px"
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="absolute inset-0 bg-linear-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="text-lg font-bold text-white">{activeCategory.name}</p>
                  <span className="mt-3 inline-flex rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground">
                    {tHeader("viewAll")}
                  </span>
                </div>
              </Link>
            </div>
          </div>
        )}

        {/* Mobile search panel — overlays the page below the header like the
            mobile menu; mounted only while open so the input autofocuses (and
            the keyboard opens) each time. */}
        {mobileSearchOpen && (
          <div
            id="mobile-search"
            style={mobilePanelStyle}
            className="absolute inset-x-0 top-full overflow-y-auto overscroll-contain bg-background px-4 py-4 sm:px-6 lg:hidden"
          >
            <HeaderSearch inline autoFocus onNavigate={() => setMobileSearchOpen(false)} />
          </div>
        )}

        {/* Overlays the page below the header (logo row + category bar below
            lg) instead of pushing it down: absolute to the sticky header (a
            `fixed` child wouldn't work — the header's backdrop-blur makes it
            the containing block anyway), filling the rest of the screen and
            scrolling on its own; body scroll is locked while it's open (see
            the overflow effect above). `inert` while closed so its links
            aren't Tab-focusable or read by screen readers. */}
        <div
          id="mobile-nav"
          ref={mobileNavRef}
          inert={!isOpen}
          style={mobilePanelStyle}
          className={`absolute inset-x-0 top-full bg-background transition-[opacity,transform] duration-200 ease-out lg:hidden ${
            isOpen ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
          }`}
        >
          <div ref={mobileScrollRef} className="h-full overflow-x-hidden overflow-y-auto overscroll-contain">
            {/* Keyed by the drill-down path so every level change remounts it
                and replays the slide-in. */}
            <div
              key={mobileCategoryPath.join("/") || "main"}
              className={
                mobileSlideDirection === "forward"
                  ? "motion-safe:animate-slide-in-right"
                  : mobileSlideDirection === "back"
                    ? "motion-safe:animate-slide-in-left"
                    : undefined
              }
            >
              {mobileCategory ? (
                // Drilled into a category (RevZilla-style): back link, "view
                // all", then its children — tapping one with children of its own
                // goes a level deeper.
                <div>
                  <div className="sticky top-0 z-10 border-b border-border bg-background px-2 py-1.5 sm:px-4">
                    <button
                      type="button"
                      onClick={drillOutOfMobileCategory}
                      className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary-text"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="size-4"
                        aria-hidden
                      >
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                      {mobileParentCategory ? mobileParentCategory.name : tHeader("mainMenu")}
                    </button>
                  </div>
                  <nav className="flex flex-col px-4 py-3 text-sm font-medium sm:px-6">
                    <p className="px-3 pb-2 pt-1 text-lg font-bold tracking-tight text-foreground">
                      {mobileCategory.name}
                    </p>
                    <Link
                      href={`/${mobileCategory.slug}`}
                      onClick={() => setIsOpen(false)}
                      className="flex items-center justify-between rounded-lg px-3 py-3 font-semibold text-primary-text transition-colors hover:bg-muted"
                    >
                      {tHeader("viewAll")}
                      {chevronRightIcon}
                    </Link>
                    <div className="my-1 border-t border-border" />
                    {childrenOf(mobileCategory.id).map((child) =>
                      // Same 3-level cap as the desktop mega menu: inside a
                      // group (path depth 2) items are plain links even if they
                      // have subcategories — those are a filter on their page.
                      childrenOf(child.id).length > 0 && mobileCategoryPath.length < 2 ? (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => drillIntoMobileCategory(child.id)}
                          className="flex items-center justify-between rounded-lg px-3 py-3 text-left text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                        >
                          {child.name}
                          {chevronRightIcon}
                        </button>
                      ) : (
                        <Link
                          key={child.id}
                          href={`/${child.slug}`}
                          onClick={() => setIsOpen(false)}
                          className="rounded-lg px-3 py-3 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                        >
                          {child.name}
                        </Link>
                      ),
                    )}
                  </nav>
                </div>
              ) : (
                <>
                  <nav className="flex flex-col gap-1 px-4 py-3 text-sm font-medium sm:px-6">
                    <Link
                      href="/service#booking"
                      onClick={() => setIsOpen(false)}
                      className="mb-1 rounded-lg bg-primary px-3 py-3 text-center font-bold text-primary-foreground transition-colors hover:bg-primary-hover"
                    >
                      {tHeader("bookService")}
                    </Link>
                    {promoLink && (
                      <Link
                        href={promoLink.href}
                        onClick={() => setIsOpen(false)}
                        className="mb-1 rounded-lg px-3 py-3 font-bold text-white transition-opacity hover:opacity-90"
                        style={{ backgroundColor: promoLink.color ?? DEFAULT_PROMO_COLOR }}
                      >
                        {promoLink.label}
                      </Link>
                    )}
                    {/* Top-level categories — one with subcategories drills into its
                  own panel (see mobileCategory above) instead of expanding
                  in place. */}
                    {topLevelCategories.map((category) => {
                      const href = `/${category.slug}`;
                      const isActive = pathname === href;
                      return childrenOf(category.id).length > 0 ? (
                        <button
                          key={category.id}
                          type="button"
                          onClick={() => drillIntoMobileCategory(category.id)}
                          className={`flex items-center justify-between rounded-lg px-3 py-3 text-left transition-colors hover:bg-muted hover:text-primary-text ${
                            isActive ? "text-primary-text" : "text-foreground"
                          }`}
                        >
                          {category.name}
                          {chevronRightIcon}
                        </button>
                      ) : (
                        <Link
                          key={category.id}
                          href={href}
                          onClick={() => setIsOpen(false)}
                          className={`rounded-lg px-3 py-3 transition-colors hover:bg-muted hover:text-primary-text ${
                            isActive ? "text-primary-text" : "text-foreground"
                          }`}
                        >
                          {category.name}
                        </Link>
                      );
                    })}
                    <Link
                      href="/service"
                      onClick={() => setIsOpen(false)}
                      className={`rounded-lg px-3 py-3 transition-colors hover:bg-muted hover:text-primary-text ${
                        pathname === "/service" ? "text-primary-text" : "text-foreground"
                      }`}
                    >
                      {tFooter("serviceTitle")}
                    </Link>

                    <div className="my-2 border-t border-border" />

                    <Link
                      href="/about"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tFooter("aboutUs")}
                    </Link>

                    <Link
                      href="/contact"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tFooter("contactTitle")}
                    </Link>

                    <Link
                      href="/vacancies"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tFooter("vacanciesTitle")}
                    </Link>

                    <Link
                      href="/catalog"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tFooter("catalogTitle")}
                    </Link>

                    {/* <Link
                href="/privacy"
                onClick={() => setIsOpen(false)}
                className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
              >
                {tFooter("privacyTitle")}
              </Link> */}

                    <div className="my-2 border-t border-border" />

                    <Link
                      href="/wishlist"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tHeader("wishlist")}
                      {wishlistCount > 0 && <span className="text-muted-foreground"> ({wishlistCount})</span>}
                    </Link>

                    <Link
                      href="/compare"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tHeader("compare")}
                      {compareCount > 0 && <span className="text-muted-foreground"> ({compareCount})</span>}
                    </Link>

                    <Link
                      href="/cart"
                      onClick={() => setIsOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                    >
                      {tHeader("cart")}
                      {cartCount > 0 && <span className="text-muted-foreground"> ({cartCount})</span>}
                    </Link>

                    {user ? (
                      <>
                        {user.role === "ADMIN" || user.role === "OPERATOR" ? (
                          <NextLink
                            href="/admin"
                            onClick={() => setIsOpen(false)}
                            className="mt-2 rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                          >
                            {tHeader("adminPanel")}
                          </NextLink>
                        ) : (
                          <Link
                            href="/account"
                            onClick={() => setIsOpen(false)}
                            className="mt-2 rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                          >
                            {tHeader("myAccount")}
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="rounded-full bg-primary px-4 py-2.5 text-center font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                        >
                          {tHeader("logout")}
                        </button>
                      </>
                    ) : (
                      <Link
                        href="/login"
                        onClick={() => setIsOpen(false)}
                        className="mt-2 rounded-full bg-primary px-4 py-2.5 text-center font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                      >
                        {tHeader("myAccount")}
                      </Link>
                    )}

                    {companyInfo && (
                      <div className="mt-4 flex flex-col gap-1 border-t border-border pt-4">
                        <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {tFooter("contactTitle")}
                        </p>
                        {companyInfo?.phone && (
                          <a
                            href={telHref(companyInfo.phone)}
                            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-foreground transition-colors hover:bg-muted hover:text-primary-text"
                          >
                            {phoneIcon}
                            {companyInfo.phone}
                          </a>
                        )}
                        <div className="mt-2 flex items-center gap-2 px-3">
                          <Link
                            href={locationHref}
                            onClick={() => setIsOpen(false)}
                            aria-label={tFooter("locationLabel")}
                            title={tFooter("locationLabel")}
                            className="flex size-9 items-center justify-center rounded-full border border-border transition-colors hover:border-primary"
                          >
                            {locationPinIcon}
                          </Link>
                          {socialLinks.map((social) => (
                            <a
                              key={social.label}
                              href={social.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={social.label}
                              className="flex size-9 items-center justify-center rounded-full border border-border text-primary-text transition-colors hover:border-primary [&>svg]:size-4"
                            >
                              {social.icon}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </nav>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <MobileBottomNav
        menuOpen={isOpen}
        searchOpen={mobileSearchOpen}
        onToggleMenu={() => {
          // Opening hides the category bar; closing needs no panel height.
          measureMobilePanelTop(false);
          setIsOpen((open) => !open);
          setMobileSearchOpen(false);
          setMobileCategoryPath([]);
          setMobileSlideDirection("none");
        }}
        onToggleSearch={() => {
          measureMobilePanelTop(true);
          setMobileSearchOpen((open) => !open);
          setIsOpen(false);
        }}
        onClosePanels={closeMobilePanels}
        menuButtonRef={mobileMenuButtonRef}
        garage={garage}
        wishlistCount={wishlistCount}
        cartCount={cartCount}
      />
    </>
  );
}
