"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { resolveApiErrorMessage } from "@/lib/api-errors";
import { formatPrice } from "@/lib/format";
import { getCartItemDisplay, recomputeCart } from "@/lib/cart-item-display";
import { dispatchCartItemChanged } from "@/lib/cart-events";
import { dispatchCountChanged, CART_COUNT_CHANGED_EVENT } from "@/lib/badge-count-events";
import { getMyCart, removeFromCart, updateCartItemQuantity, type Cart, type CartItem } from "@/lib/api/cart";
import { usePopoverMenu } from "./usePopoverMenu";
import { QuantityStepper } from "./QuantityStepper";

const PREVIEW_LIMIT = 4;

export function CartDropdown({ initialCount }: { initialCount: number }) {
  const locale = useLocale() as "ka" | "en" | "ru";
  const tHeader = useTranslations("Header");
  const tCart = useTranslations("Cart");
  const tErrors = useTranslations("ApiErrors");
  // Reflects a mutation made elsewhere on the page (AddToCartButton on a
  // product/vehicle card) without a `router.refresh()` — see
  // badge-count-events.ts. Only matters while the dropdown is closed
  // (`cart === null`, badge showing `initialCount`); once opened, `cart`'s
  // own itemCount takes over below.
  const [countOverride, setCountOverride] = useState<number | null>(null);
  useEffect(() => {
    function handleCountChanged(event: Event) {
      setCountOverride((event as CustomEvent<number>).detail);
    }
    window.addEventListener(CART_COUNT_CHANGED_EVENT, handleCountChanged);
    return () => window.removeEventListener(CART_COUNT_CHANGED_EVENT, handleCountChanged);
  }, []);
  // arrowNav: false — this popover mixes links/images/a quantity stepper
  // under one panel, not a list of role="menuitem" commands, so only
  // Escape-to-close applies (see attachMenuKeyboardNav's own comment for
  // why the other header dropdowns get the same treatment while UserMenu/
  // Header's account menu get full arrow-key nav).
  const { open, setOpen, containerRef, triggerRef } = usePopoverMenu({ arrowNav: false });
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingId, setPendingId] = useState<number | null>(null);

  async function handleToggle() {
    const next = !open;
    setOpen(next);
    if (!next) {
      // Drops the locally-fetched cart on close so the badge falls back to
      // countOverride/initialCount again instead of permanently shadowing
      // them — without this, a mutation elsewhere (e.g. AddToCartButton on a
      // product page, which dispatches CART_COUNT_CHANGED_EVENT — see
      // badge-count-events.ts) never showed up here again until a hard
      // reload, since `cart` stayed non-null for the rest of the session
      // once the dropdown had been opened once.
      setCart(null);
      return;
    }

    setLoading(true);
    try {
      setCart(await getMyCart());
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, tCart("loadError")));
    } finally {
      setLoading(false);
    }
  }

  async function handleQuantityChange(item: CartItem, nextQuantity: number) {
    setPendingId(item.id);
    // The variant's/listing's own id — what AddToCartButton keys its
    // `itemId` prop on, not this cart row's own id — see cart-events.ts.
    const itemId = item.productVariant?.id ?? item.vehicleListing?.id;
    try {
      // Captured from inside the setCart updater (which always sees the
      // latest `cart`, unlike this closure's own stale reference) so the
      // dispatch below carries the exact same recomputed total the badge
      // itself just switched to — null if the dropdown got closed (cart
      // reset to null) while this request was in flight, same guard the
      // updater itself already had.
      let recomputed: Cart | null = null;
      if (nextQuantity < 1) {
        await removeFromCart(item.id);
        setCart((current) => {
          if (!current) return current;
          recomputed = recomputeCart(current.items.filter((existing) => existing.id !== item.id));
          return recomputed;
        });
        if (itemId != null) {
          dispatchCartItemChanged({ itemType: item.itemType, itemId, cartItem: null });
        }
      } else {
        const updated = await updateCartItemQuantity(item.id, nextQuantity);
        setCart((current) => {
          if (!current) return current;
          recomputed = recomputeCart(
            current.items.map((existing) => (existing.id === item.id ? updated : existing)),
          );
          return recomputed;
        });
        if (itemId != null) {
          dispatchCartItemChanged({
            itemType: item.itemType,
            itemId,
            cartItem: { id: updated.id, quantity: updated.quantity },
          });
        }
      }
      // Tells this same badge (and any other page's CartDropdown instance,
      // though there's only ever one) the fresh total directly, instead of
      // a `router.refresh()` that would re-run this whole route's server
      // component tree just to update one integer.
      if (recomputed) {
        dispatchCountChanged(CART_COUNT_CHANGED_EVENT, (recomputed as Cart).itemCount);
      }
    } catch (error) {
      toast.error(resolveApiErrorMessage(error, tErrors, tCart("updateError")));
    } finally {
      setPendingId(null);
    }
  }

  // Falls back to the server-rendered count until the dropdown is opened
  // for the first time (avoids an extra full-cart fetch on every page load
  // just to keep this badge in sync — see (guest)/layout.tsx) — countOverride
  // (a mutation elsewhere on the page) takes priority over that stale
  // server-rendered value whenever one has arrived.
  const count = cart?.itemCount ?? countOverride ?? initialCount;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={tHeader("cart")}
        aria-haspopup="true"
        aria-expanded={open}
        className="relative flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:border-primary hover:text-primary-text sm:size-10"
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
          <path d="M6 6h15l-1.5 9h-12z" />
          <path d="M6 6 5 3H2" />
          <circle cx="9" cy="20" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="18" cy="20" r="1.5" fill="currentColor" stroke="none" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-x-3 top-[4.25rem] z-50 overflow-hidden rounded-xl border border-border bg-card shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80"
        >
          {loading ? (
            <p className="p-4 text-sm text-muted-foreground">…</p>
          ) : !cart || cart.items.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{tCart("empty")}</p>
          ) : (
            <>
              <ul className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto">
                {cart.items.slice(0, PREVIEW_LIMIT).map((item) => {
                  const { href, title, subtitle, imageUrl } = getCartItemDisplay(item, locale);
                  const stockQuantity = item.productVariant?.stockQuantity ?? item.vehicleListing?.stockQuantity ?? 1;
                  const pending = pendingId === item.id;
                  return (
                    <li key={item.id} className="flex flex-col gap-2 p-3">
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-3 transition-colors hover:text-primary-text"
                      >
                        <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                          {imageUrl ? (
                            <Image src={imageUrl} alt={title} fill sizes="48px" className="object-cover" />
                          ) : (
                            <div className="size-full border border-dashed border-border" />
                          )}
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-medium text-foreground">{title}</span>
                          {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
                        </div>
                      </Link>

                      <div className="flex items-center justify-between gap-3 pl-15">
                        <QuantityStepper
                          quantity={item.quantity}
                          onDecrease={() => handleQuantityChange(item, item.quantity - 1)}
                          onIncrease={() => handleQuantityChange(item, item.quantity + 1)}
                          decrementDisabled={pending}
                          incrementDisabled={pending || item.quantity >= stockQuantity}
                          decreaseLabel={tCart("decreaseQuantity")}
                          increaseLabel={tCart("increaseQuantity")}
                          size="sm"
                        />
                        <span className="text-sm font-semibold text-primary-text">
                          {item.priceUnavailable ? "—" : formatPrice(item.lineTotal)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {cart.items.length > PREVIEW_LIMIT && (
                <p className="border-t border-border px-3 py-2 text-center text-xs text-muted-foreground">
                  +{cart.items.length - PREVIEW_LIMIT}
                </p>
              )}

              <div className="border-t border-border p-3">
                <div className="flex items-center justify-between text-sm font-semibold text-foreground">
                  <span>{tCart("subtotal")}</span>
                  <span className="text-primary-text">{formatPrice(cart.subtotal)}</span>
                </div>
                <Link
                  href="/cart"
                  onClick={() => setOpen(false)}
                  className="mt-3 block rounded-full bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                >
                  {tCart("viewCart")}
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
