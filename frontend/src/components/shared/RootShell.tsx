import { headers } from "next/headers";
import { Noto_Sans, Noto_Sans_Georgian, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/providers/theme-provider";
import { Toaster } from "@/components/shared/Toaster";
import { SessionLossRedirector } from "@/components/shared/SessionLossRedirector";
import "@/app/globals.css";

// Most of this site's content is Georgian — Geist (the create-next-app
// default) only ships a `latin` subset with no Georgian glyphs, so every
// Georgian heading/body text was silently falling back to the OS default
// font. Noto Sans Georgian covers both `georgian` and `latin` in one
// family, so Georgian text and Latin/numbers stay visually consistent.
//
// No `weight` list: it's a variable font, so omitting it loads ONE file per
// subset covering every weight 400–800 we use — listing five weights made
// next/font fetch five static instances per subset instead.
const notoSans = Noto_Sans_Georgian({
  variable: "--font-sans",
  subsets: ["latin", "georgian"],
});

// Noto Sans Georgian has no Cyrillic glyphs, so /ru text fell back to Arial
// (mismatched look, slight layout shift). The same design family's Cyrillic
// subset sits next in the font stack (globals.css) — its @font-face carries
// a Cyrillic unicode-range, so the browser only downloads it on pages that
// actually contain Cyrillic. Not preloaded for the same reason.
const notoSansCyrillic = Noto_Sans({
  variable: "--font-cyrillic",
  subsets: ["cyrillic"],
  preload: false,
});

// Monospace is only used for VIN codes (account garage) and admin screens —
// not preloaded on every storefront page; it loads when first used.
const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  preload: false,
});

export async function RootShell({
  lang,
  children,
}: {
  lang: string;
  children: React.ReactNode;
}) {
  // next-themes renders its own pre-hydration <script> (the theme-flash
  // guard) via dangerouslySetInnerHTML, which the site's script-src CSP
  // (proxy.ts) would otherwise silently block — its nonce prop is exactly
  // the escape hatch the library provides for this.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang={lang}
      className={`${notoSans.variable} ${notoSansCyrillic.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem nonce={nonce}>
          {children}
          {/* Clear of the storefront's MobileBottomNav (0 elsewhere). */}
          <Toaster
            offset={{ bottom: "calc(24px + var(--mobile-bottom-nav-height, 0px))" }}
            mobileOffset={{ bottom: "calc(16px + var(--mobile-bottom-nav-height, 0px))" }}
          />
          <SessionLossRedirector />
        </ThemeProvider>
      </body>
    </html>
  );
}
