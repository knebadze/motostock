import rateLimit from "express-rate-limit";
import { ROLES } from "../lib/roles.js";

// Baseline DoS/abuse guard applied to every /api request (see app.ts),
// split into a generous read budget and a tighter write budget instead of
// one shared bucket for both. A single page load's server-rendered layout +
// homepage-section fan-out alone can be a dozen-plus GETs (categories,
// company-info, hero slides, several homepage sections, badge counts, ...),
// and in dev, React Strict Mode double-invokes client effects that also
// fetch — a shared 300/min budget covering both reads and writes was
// tripping after just a handful of ordinary page refreshes, nowhere near
// actual scraping/abuse. Reads carry no mutation risk on their own (this is
// a public storefront's catalog data), so they get a much higher ceiling
// here; writes keep the original tighter budget as a backstop for whichever
// mutating endpoint doesn't already have its own specific limiter (see
// checkoutRateLimit/uploadRateLimit/etc. below, which stack on top of this
// for the more sensitive ones). authRateLimit below stacks on top of the
// write budget for the sensitive auth endpoints specifically.
//
// /visitors/ping is explicitly skipped from both — it's a silent, no-side-
// effect-if-dropped background heartbeat (VisitorPingBeacon.tsx) that has no
// business sharing either budget with a page's actual API calls. It gets its
// own separate, generous budget instead — see visitorPingRateLimit below,
// applied directly on that route.
const isPingRoute = (req: { path: string }) => req.path === "/visitors/ping";
const isReadRequest = (req: { method: string }) => req.method === "GET" || req.method === "HEAD";

export const globalReadRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isPingRoute(req) || !isReadRequest(req),
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

export const globalWriteRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isPingRoute(req) || isReadRequest(req),
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

// See globalReadRateLimit/globalWriteRateLimit's comment above for why this
// exists as its own budget instead of just relying on the shared ones. Generous — each browser tab
// pings once every 2 minutes (PING_INTERVAL_MS) plus once immediately on
// mount, so even a dozen tabs open at once from the same IP stays far under
// this; the two DB writes per call (visitorsRepository.touchPresence/
// recordVisit) are cheap idempotent upserts, so there's no real abuse cost
// to worry about even at this budget's ceiling.
export const visitorPingRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

// Factory, not one shared export — each call below produces its own
// independent limiter (its own in-memory counter), so unrelated auth
// actions never draw against the same per-IP budget. Before this, a single
// `authRateLimit` instance was reused across register/login/forgot-password/
// reset-password/verify-email/both OAuth providers/change-password — a
// legitimate user who mistyped their password a few times, then tried
// Google login, then requested a password reset, all from one network,
// could exhaust that one shared 20-per-15-min bucket and get a generic 429
// on an action they hadn't actually abused.
function createAuthRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { message: "Too many attempts, please try again later", code: "TOO_MANY_REQUESTS" } },
  });
}

// One independent limiter per logical action group. forgot-password and
// reset-password share `passwordResetRateLimit` (one real flow, two
// requests); the 4 OAuth routes share `oauthRateLimit` (they never take
// user-supplied credentials directly, so contending with each other is
// low-risk — the callback exchanging a code is what actually matters).
export const loginRateLimit = createAuthRateLimit();
export const registerRateLimit = createAuthRateLimit();
export const passwordResetRateLimit = createAuthRateLimit();
export const emailVerificationRateLimit = createAuthRateLimit();
export const oauthRateLimit = createAuthRateLimit();
export const changePasswordRateLimit = createAuthRateLimit();

// Checkout preview/place both accept a free-typed promoCode — without this,
// a logged-in account could brute-force short/guessable codes at
// globalWriteRateLimit's full 300/min. Budgeted for real interactive use
// (toggling delivery/payment method/address/bank/delivery speed each re-fires a
// preview) while still meaningfully capping scripted guessing.
export const checkoutRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

// Authenticated but still self-service and email-sending — caps how often
// a signed-in-but-unverified account can trigger a resend.
export const resendVerificationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "TOO_MANY_REQUESTS" } },
});

// Public, unauthenticated, and triggers an outbound email per call — without
// this, POST /newsletter/subscribe could be used to spam arbitrary inboxes
// with confirmation emails at globalWriteRateLimit's full 300/min.
export const newsletterRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "TOO_MANY_REQUESTS" } },
});

// POST /stock-notifications — public, and every row can later trigger an
// email, so it gets its own tight limiter like the newsletter signup.
export const stockNotificationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "TOO_MANY_REQUESTS" } },
});

// PATCH /users/me/profile — its phone-conflict 409 would otherwise let an
// account probe which phone numbers are registered at the global write rate.
export const profileUpdateRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "TOO_MANY_REQUESTS" } },
});

// Public "call me back" form (callback-requests module) — anonymous and
// every call emails staff, same reasoning as newsletterRateLimit.
export const callbackRequestRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "TOO_MANY_REQUESTS" } },
});

// Authenticated (requireAuth on the whole router — see vin-decode.routes.ts)
// but every call triggers a real outbound lookup against NHTSA and/or
// Vincario (vin-decode.providers.ts), the latter a keyed, presumably
// billed-per-lookup API, with no per-VIN caching. Without this, any
// authenticated account — including a freshly self-registered one — could
// script up to globalWriteRateLimit's full 300/min per IP, indefinitely across
// IPs, racking up provider billing and/or getting the server's outbound IP
// rate-limited by NHTSA. Same reasoning as oauthRateLimit/newsletterRateLimit
// above (both cap an endpoint specifically because it triggers an outbound
// call to an external service), just missed when this route was added.
// Budgeted generously for real use (a customer decoding a few VINs while
// adding vehicles) while meaningfully capping scripted lookups.
export const vinDecodeRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

// Public (guest or authenticated), and every call relays a real WhatsApp
// message to the support rep's own phone via the Cloud API — without this,
// POST /whatsapp-chat/messages could be scripted to flood the rep's
// WhatsApp at globalWriteRateLimit's full 300/min, same reasoning as
// newsletterRateLimit above.
export const whatsappChatRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

// Public, Meta-facing GET used only for the webhook verification handshake
// (whatsapp-chat.controller.ts's verifyWebhook) — without this, anyone who
// discovers the webhook URL could script unlimited guesses at
// WHATSAPP_WEBHOOK_VERIFY_TOKEN against globalReadRateLimit's full 1000/min
// (this is a GET) instead of a budget of its own. Meta itself only calls this a handful of
// times (initial setup, and whenever the webhook config is re-saved), so
// this stays well clear of legitimate use.
export const whatsappWebhookVerifyRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});

// Authenticated (requireAuth on the route) but otherwise a plain self-service
// write with no rate limit of its own before this — every other
// write-with-real-side-effects endpoint in this file got its own tighter
// limiter after a specific incident/review; this one was missed. Each
// submission runs assertNoDuplicate plus a DB write and lands in the admin's
// moderation queue — without this, a single account could script up to
// globalWriteRateLimit's full 300/min, flooding that queue with junk brand/model/
// variant combinations. Budgeted low (this is a rare, once-in-a-while action
// for a real customer, not something legitimate use ever needs to repeat
// quickly) rather than matching a normal-interactive-use budget like
// checkoutRateLimit's.
export const vehicleCatalogSubmitRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "TOO_MANY_REQUESTS" } },
});

// Image-upload routes. Almost all sit behind requireRole(ADMIN) already, so
// for staff this is only a second line of defense against a compromised
// session flooding disk writes — a real catalog session (several products,
// each with logo/main image/variant images) easily passes 30 uploads in ten
// minutes, which used to lock the admin out mid-work. Staff therefore get a
// much larger budget; customers (garage photos) keep the tight one. Runs
// after requireAuth on every route that uses it, so req.user is set.
const STAFF_UPLOAD_LIMIT = 300;
const CUSTOMER_UPLOAD_LIMIT = 30;

export const uploadRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: (req) =>
    req.user?.role === ROLES.ADMIN || req.user?.role === ROLES.OPERATOR
      ? STAFF_UPLOAD_LIMIT
      : CUSTOMER_UPLOAD_LIMIT,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "ძალიან ბევრი ატვირთვა მოკლე დროში — სცადეთ რამდენიმე წუთში" } },
});

// Promo click counters (special offers, hero slides) — a real click is a
// page navigation, so a handful a minute is already generous; this just
// keeps one script from inflating the admin's click numbers. Shared budget.
export const promoClickRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please slow down", code: "TOO_MANY_REQUESTS" } },
});
