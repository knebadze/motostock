// Shared look of a MobileBottomNav tab (icon over a small caption) — also
// used by GarageHeaderPanel's bottomNav variant, which renders its own
// trigger button.
export function bottomNavTabClassName(active: boolean): string {
  return `flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium leading-none transition-colors ${
    active ? "text-primary-text" : "text-muted-foreground hover:text-foreground"
  }`;
}

export function BottomNavBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
      {count > 99 ? "99+" : count}
    </span>
  );
}
