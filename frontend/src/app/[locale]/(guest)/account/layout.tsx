import { redirect as nextRedirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getCurrentUserOrThrowFromServer } from "@/lib/api/server";
import { AccountSidebar } from "@/components/account/AccountSidebar";

export default async function AccountLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUserOrThrowFromServer();

  if (!user) {
    const locale = await getLocale();
    redirect({ href: "/login", locale });
    return null;
  }

  // Staff (ADMIN/OPERATOR) have no customer profile — their "account" is
  // the admin panel (same rule as Header.tsx's account menu). Any /account/*
  // link they follow (e.g. the shop's "my garage" filter, the service page)
  // lands there instead of a customer area that isn't theirs. Plain
  // next/navigation redirect: /admin isn't locale-routed.
  if (user.role === "ADMIN" || user.role === "OPERATOR") {
    nextRedirect("/admin");
  }

  // Hard gate — an unverified account never reaches any /account/* page,
  // not just checkout (see orders.service.ts's assertEmailVerified for the
  // other half of this gate).
  if (!user.emailVerified) {
    const locale = await getLocale();
    redirect({ href: "/verify-required", locale });
    return null;
  }

  return (
    // A <div>, not <main>: this already renders inside the guest layout's
    // <main> — a page has only one.
    <div className="flex-1">
      <div className="mx-auto max-w-site px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[260px_1fr]">
          <AccountSidebar user={user} />
          <div className="min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
