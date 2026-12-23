import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/shared/SiteHeader";
import { Footer } from "@/components/shared/Footer";
import { CookieNotice } from "@/components/shared/CookieNotice";
import { ScrollToTopButton } from "@/components/shared/ScrollToTopButton";
import { ChatWidget } from "@/components/shared/ChatWidget";
import { NavigationProgress } from "@/components/shared/NavigationProgress";
import {
  getCompanyInfoFromServer,
  getCurrentUserFromServer,
  getGarageContextFromServer,
} from "@/lib/api/server";
import { GuestGarageClaimer } from "@/components/garage/GuestGarageClaimer";
import { ActiveVehicleProvider } from "@/components/garage/ActiveVehicleContext";
import { formatGarageVehicleLabel } from "@/lib/format";

export default async function GuestLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Only what the layout itself needs before streaming: company info
  // (cross-request cached) and the garage (the fit badges in `children`
  // need it). SiteHeader fetches the header's data itself, in parallel
  // with the page, through the same cache()'d fetchers; the chat FAQ loads
  // only when the widget is opened; the guest-garage claim streams in on
  // its own (GuestGarageClaimSlot) instead of holding up the page.
  const [companyInfo, garage] = await Promise.all([getCompanyInfoFromServer(), getGarageContextFromServer()]);
  const tCommon = await getTranslations("Common");

  return (
    <>
      {/* Skip link (WCAG 2.4.1) — the first Tab stop on every page: hidden
          until focused, then jumps past the header and category menu
          straight to the page content. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-70 focus:rounded-full focus:bg-primary focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        {tCommon("skipToContent")}
      </a>
      {/* useSearchParams needs a Suspense boundary of its own. */}
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <SiteHeader />
      {/* Signed in with vehicles still in the guest cookie → move them into
          the account garage (once), then tell the customer. */}
      <Suspense fallback={null}>
        <GuestGarageClaimSlot />
      </Suspense>
      {/* The page's one <main> (nested layouts use plain elements) — the
          skip link's target; tabIndex lets it take focus. */}
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {/* Every product card below gets the active garage vehicle for its
            "✓ fits" badge (one batched check per page). */}
        <ActiveVehicleProvider
          value={
            garage.activeVehicle
              ? {
                  vehicleCatalogId: garage.activeVehicle.vehicleCatalog.id,
                  label: formatGarageVehicleLabel(garage.activeVehicle),
                }
              : null
          }
        >
          {children}
        </ActiveVehicleProvider>
      </main>
      <Footer />
      <CookieNotice />
      <ScrollToTopButton />
      <ChatWidget whatsappChatEnabled={companyInfo.whatsappChatEnabled} />
    </>
  );
}

async function GuestGarageClaimSlot() {
  const user = await getCurrentUserFromServer();
  return user ? <GuestGarageClaimer /> : null;
}
