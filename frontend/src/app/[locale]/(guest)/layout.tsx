import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/shared/SiteHeader";
import { sanitizeRichText } from "@/lib/sanitize-html";
import { Footer } from "@/components/shared/Footer";
import { CookieNotice } from "@/components/shared/CookieNotice";
import { ScrollToTopButton } from "@/components/shared/ScrollToTopButton";
import { ChatWidget } from "@/components/shared/ChatWidget";
import { NavigationProgress } from "@/components/shared/NavigationProgress";
import {
  getCompanyInfoFromServer,
  getCurrentUserFromServer,
  getFaqListFromServer,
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
  // SiteHeader fetches the rest of the header's data itself (same
  // cache()'d fetchers — no duplicate requests).
  const [locale, user, companyInfo, faqs, garage] = await Promise.all([
    getLocale(),
    getCurrentUserFromServer(),
    getCompanyInfoFromServer(),
    getFaqListFromServer(),
    getGarageContextFromServer(),
  ]);

  const typedLocale = locale as "ka" | "en" | "ru";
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
      {user && <GuestGarageClaimer />}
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
      <ChatWidget
        faqs={faqs.map((faq) => ({
          id: faq.id,
          question: faq.question[typedLocale],
          answerHtml: sanitizeRichText(faq.answer[typedLocale]),
        }))}
        whatsappChatEnabled={companyInfo.whatsappChatEnabled} />
    </>
  );
}
