// Fire-and-forget click counters for homepage promos (hero slide buttons,
// special offers) — the admin lists show the totals. keepalive lets the
// request finish even though the click navigates away right after; any
// failure is swallowed so analytics can never break the navigation.
export function trackPromoClick(kind: "hero-slides" | "special-offers", id: number): void {
  try {
    void fetch(`${process.env.NEXT_PUBLIC_API_URL}/${kind}/${id}/click`, {
      method: "POST",
      keepalive: true,
      credentials: "include",
    }).catch(() => {});
  } catch {
    // ignore
  }
}
