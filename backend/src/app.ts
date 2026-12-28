import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { pinoHttp } from "pino-http";
import { corsAllowedOrigins, env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./config/prisma.js";
import { responseValidationMiddleware } from "./middleware/response-validation.middleware.js";
import { ApiError } from "./lib/ApiError.js";
import { generateOpenApiDocument } from "./docs/openapi.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { oauthRouter } from "./modules/oauth/oauth.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { addressesRouter } from "./modules/addresses/addresses.routes.js";
import { garageRouter } from "./modules/garage/garage.routes.js";
import { productViewsRouter } from "./modules/product-views/product-views.routes.js";
import { wishlistRouter } from "./modules/wishlist/wishlist.routes.js";
import { compareRouter } from "./modules/compare/compare.routes.js";
import { cartRouter } from "./modules/cart/cart.routes.js";
import { categoriesRouter } from "./modules/categories/categories.routes.js";
import { settingsRouter } from "./modules/settings/settings.routes.js";
import { brandsRouter } from "./modules/brands/brands.routes.js";
import { modelsRouter } from "./modules/models/models.routes.js";
import { lookupsRouter } from "./modules/lookups/lookups.routes.js";
import { vehicleCatalogRouter } from "./modules/vehicle-catalog/vehicle-catalog.routes.js";
import { vehicleListingRouter } from "./modules/vehicle-listing/vehicle-listing.routes.js";
import { vehicleListingDiscountsRouter } from "./modules/vehicle-listing-discounts/vehicle-listing-discounts.routes.js";
import { vehicleListingImagesRouter } from "./modules/vehicle-listing-images/vehicle-listing-images.routes.js";
import { attributesRouter } from "./modules/attributes/attributes.routes.js";
import { attributeOptionsRouter } from "./modules/attribute-options/attribute-options.routes.js";
import { categoryFiltersRouter } from "./modules/category-filters/category-filters.routes.js";
import { vehicleCategoryFiltersRouter } from "./modules/vehicle-category-filters/vehicle-category-filters.routes.js";
import { productBrandsRouter } from "./modules/product-brands/product-brands.routes.js";
import { unitsRouter } from "./modules/units/units.routes.js";
import { productsRouter } from "./modules/products/products.routes.js";
import { searchRouter } from "./modules/search/search.routes.js";
import { productTagsRouter, tagsRouter } from "./modules/tags/tags.routes.js";
import { productFitmentRouter } from "./modules/product-fitment/product-fitment.routes.js";
import { productFitmentRulesRouter } from "./modules/product-fitment-rules/product-fitment-rules.routes.js";
import {
  productBuyTogetherAdminRouter,
  productBuyTogetherRouter,
} from "./modules/product-buy-together/product-buy-together.routes.js";
import { productVariantsRouter } from "./modules/product-variants/product-variants.routes.js";
import { productVariantImagesRouter } from "./modules/product-variant-images/product-variant-images.routes.js";
import { productVariantDiscountsRouter } from "./modules/product-variant-discounts/product-variant-discounts.routes.js";
import { finaSyncRouter } from "./modules/fina-sync/fina-sync.routes.js";
import { scheduledJobsRouter } from "./modules/scheduled-jobs/scheduled-jobs.routes.js";
import { cacheRouter } from "./modules/cache/cache.routes.js";
import { errorLogsRouter } from "./modules/error-logs/error-logs.routes.js";
import { companyInfoRouter } from "./modules/company-info/company-info.routes.js";
import { termsRouter } from "./modules/terms/terms.routes.js";
import { privacyPolicyRouter } from "./modules/privacy-policy/privacy-policy.routes.js";
import { shippingPolicyRouter } from "./modules/shipping-policy/shipping-policy.routes.js";
import { callbackRequestsRouter } from "./modules/callback-requests/callback-requests.routes.js";
import { stockNotificationsRouter } from "./modules/stock-notifications/stock-notifications.routes.js";
import { emailTemplatesRouter } from "./modules/email-templates/email-templates.routes.js";
import { orderStatusesRouter } from "./modules/order-statuses/order-statuses.routes.js";
import { vinDecodeRouter } from "./modules/vin-decode/vin-decode.routes.js";
import { heroSlidesRouter } from "./modules/hero-slides/hero-slides.routes.js";
import { collectionsRouter } from "./modules/collections/collections.routes.js";
import { specialOffersRouter } from "./modules/special-offers/special-offers.routes.js";
import { homepageSectionsRouter } from "./modules/homepage-sections/homepage-sections.routes.js";
import { bulkDiscountsRouter } from "./modules/bulk-discounts/bulk-discounts.routes.js";
import { bulkDiscountEventsRouter } from "./modules/bulk-discount-events/bulk-discount-events.routes.js";
import { promoCodesRouter } from "./modules/promo-codes/promo-codes.routes.js";
import { ordersRouter } from "./modules/orders/orders.routes.js";
import { compatibilityRouter } from "./modules/compatibility/compatibility.routes.js";
import {
  productRecommendationsRouter,
  recommendationsRouter,
} from "./modules/recommendations/recommendations.routes.js";
import { newsletterRouter } from "./modules/newsletter/newsletter.routes.js";
import { newsletterCampaignsRouter } from "./modules/newsletter-campaigns/newsletter-campaigns.routes.js";
import { fraudRouter } from "./modules/fraud/fraud.routes.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { teamMembersRouter } from "./modules/team-members/team-members.routes.js";
import { galleryImagesRouter } from "./modules/gallery-images/gallery-images.routes.js";
import { driveMenuRouter } from "./modules/drive-menu/drive-menu.routes.js";
import { specialOrderItemsRouter } from "./modules/special-order-items/special-order-items.routes.js";
import { banksRouter } from "./modules/banks/banks.routes.js";
import { mediaRouter } from "./modules/media/media.routes.js";
import { shareImageRouter } from "./modules/share-image/share-image.routes.js";
import { slugRedirectsRouter } from "./modules/slug-redirects/slug-redirects.routes.js";
import { faqRouter } from "./modules/faq/faq.routes.js";
import { vacanciesRouter } from "./modules/vacancies/vacancies.routes.js";
import { serviceTypesRouter } from "./modules/service-types/service-types.routes.js";
import { serviceRecordsRouter } from "./modules/service-records/service-records.routes.js";
import { sessionsRouter } from "./modules/sessions/sessions.routes.js";
import { visitorsRouter } from "./modules/visitors/visitors.routes.js";
import { whatsappChatRouter } from "./modules/whatsapp-chat/whatsapp-chat.routes.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { requireAuth, requireRole } from "./middleware/auth.middleware.js";
import { globalReadRateLimit, globalWriteRateLimit } from "./middleware/rateLimit.middleware.js";
import { ROLES } from "./lib/roles.js";
import { rejectNullBytes } from "./middleware/null-byte.middleware.js";

export const app = express();

// Required for req.ip (see lib/request-ip.ts) to reflect the real client
// address instead of a reverse proxy's — Express only parses
// X-Forwarded-For when trust proxy is set. `1` trusts exactly one hop
// (a typical single nginx/PaaS-proxy deployment); adjust if this app ever
// sits behind more than one proxy layer.
app.set("trust proxy", 1);

// Gated on BACKEND_PUBLIC_URL's own declared scheme (the same var DEPLOY.md
// has the admin set per phase) rather than NODE_ENV — production can still
// mean plain HTTP during DEPLOY.md's initial IP-only test phase (no
// domain/TLS yet), and helmet's default CSP directives include
// upgrade-insecure-requests unconditionally. Left on, that forces every
// asset a browser loads from a page carrying this header (notably the
// admin-only /api/docs Swagger UI below) to https, which fails outright
// with no :443 listener — the exact bug this mirrors on the frontend's own
// CSP (see proxy.ts's siteIsHttps).
const backendIsHttps = (env.BACKEND_PUBLIC_URL ?? "").startsWith("https://");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        ...(backendIsHttps ? {} : { "upgrade-insecure-requests": null }),
      },
    },
  }),
);
app.use(
  cors({
    origin(origin, callback) {
      // No Origin header (server-to-server calls, curl, same-origin
      // requests) — nothing to check against, let it through same as
      // before. Otherwise it must be one of the configured allow-listed
      // origins (see config/env.ts's corsAllowedOrigins).
      if (!origin || corsAllowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      // ApiError (403), not a plain Error — a plain Error reached
      // error.middleware.ts as a 500 and was persisted to ErrorLog, so any
      // request with a forged Origin header (even a GET) wrote a row.
      // Still rejected outright, same as before, just without the log.
      callback(new ApiError(403, "Not allowed by CORS"));
    },
    credentials: true,
  }),
);
app.use(cookieParser());
// `verify` stashes the pre-parse raw bytes on req.rawBody — needed by the
// WhatsApp webhook's signature check (see whatsapp-cloud-api.ts's
// verifyWebhookSignature), which HMACs the exact bytes Meta signed, not a
// reserialized version of the parsed body.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  }),
);
app.use(pinoHttp({ logger }));
// Before any route can hand a NUL byte to Prisma — see null-byte.middleware.ts.
app.use(rejectNullBytes);

// Dev-only: warns when a JSON response doesn't match its documented OpenAPI
// schema (the frontend's types are generated from those docs) — see
// response-validation.middleware.ts.
if (env.NODE_ENV !== "production") {
  app.use(responseValidationMiddleware);
}

// Readiness, not just "the process is up": answers 503 when the database is
// unreachable, so the Docker healthcheck (docker-compose.yml) and any
// external uptime monitor see the outage instead of a cheerful "ok" from an
// app that can't serve a single real page. Bounded by a short timeout so a
// hung DB connection fails the check rather than hanging it. Failures log
// at warn, not error — logger.error persists to ErrorLog and goes to Sentry,
// and this runs every 10s while the DB is down.
const HEALTH_DB_TIMEOUT_MS = 2_000;

app.get("/api/health", async (_req, res) => {
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_resolve, reject) =>
        setTimeout(() => reject(new Error("Database health check timed out")), HEALTH_DB_TIMEOUT_MS).unref(),
      ),
    ]);
    res.status(200).json({ status: "ok", db: "up" });
  } catch (err) {
    logger.warn({ err }, "Health check: database unreachable");
    res.status(503).json({ status: "error", db: "down" });
  }
});

// Applied to every /api route (uploads/static assets are exempt — browsers
// legitimately fetch many images per page). Each middleware only acts on its
// own half of the split (GET/HEAD vs everything else — see
// rateLimit.middleware.ts's comment), so exactly one of the two actually
// counts a given request. Auth routes stack an additional, much tighter
// authRateLimit on top of the write budget (see auth.routes.ts).
app.use("/api", globalReadRateLimit, globalWriteRateLimit);

// Customer request photos (lib/private-uploads.ts) live under
// uploads/_private and must never be served statically — staff read them
// through an authenticated route instead.
app.use("/uploads/_private", (_req, res) => {
  res.status(404).end();
});
app.use(
  "/uploads",
  helmet.crossOriginResourcePolicy({ policy: "cross-origin" }),
  // maxAge/immutable is safe here specifically because storage.ts's
  // filenames are never reused — every upload gets its own
  // `${Date.now()}-${random}${extension}` name, and "replacing" an image
  // (product photo, hero slide, ...) deletes the old file and writes a new
  // name rather than overwriting bytes at the same path (see
  // deleteUploadedImage). Without this, every product/vehicle/hero-slide
  // photo was re-fetched on every repeat visit instead of served from the
  // browser's own cache — Express defaults express.static's Cache-Control
  // to no caching at all.
  express.static(path.resolve("uploads"), { maxAge: "1y", immutable: true }),
);

app.use("/api/auth", authRouter);
app.use("/api/auth", oauthRouter);
app.use("/api/users", usersRouter);
app.use("/api/users", addressesRouter);
app.use("/api/users", garageRouter);
app.use("/api/users", productViewsRouter);
app.use("/api/users", wishlistRouter);
app.use("/api/users", compareRouter);
app.use("/api/users", cartRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/settings", settingsRouter);
app.use("/api/brands", brandsRouter);
app.use("/api/models", modelsRouter);
app.use("/api/lookups", lookupsRouter);
app.use("/api/vehicle-catalog", vehicleCatalogRouter);
app.use("/api/vehicle-listings", vehicleListingRouter);
app.use("/api/vehicle-listings/:listingId/discounts", vehicleListingDiscountsRouter);
app.use("/api/vehicle-listings/:listingId/images", vehicleListingImagesRouter);
app.use("/api/attributes", attributesRouter);
app.use("/api/attributes/:attributeId/options", attributeOptionsRouter);
app.use("/api/category-filters", categoryFiltersRouter);
app.use("/api/vehicle-category-filters", vehicleCategoryFiltersRouter);
app.use("/api/product-brands", productBrandsRouter);
app.use("/api/units", unitsRouter);
app.use("/api/products", productsRouter);
app.use("/api/search", searchRouter);
app.use("/api/products/:productId/fitments", productFitmentRouter);
app.use("/api/products/:productId/tags", productTagsRouter);
app.use("/api/tags", tagsRouter);
app.use("/api/products/:productId/fitment-rules", productFitmentRulesRouter);
app.use("/api/products/:productId/buy-together", productBuyTogetherRouter);
app.use("/api/product-buy-together", productBuyTogetherAdminRouter);
app.use("/api/product-variants", productVariantsRouter);
app.use("/api/product-variants/:variantId/discounts", productVariantDiscountsRouter);
app.use("/api/product-variants/:variantId/images", productVariantImagesRouter);
app.use("/api/fina-sync", finaSyncRouter);
app.use("/api/scheduled-jobs", scheduledJobsRouter);
app.use("/api/cache", cacheRouter);
app.use("/api/error-logs", errorLogsRouter);
app.use("/api/company-info", companyInfoRouter);
app.use("/api/terms", termsRouter);
app.use("/api/privacy-policy", privacyPolicyRouter);
app.use("/api/shipping-policy", shippingPolicyRouter);
app.use("/api/callback-requests", callbackRequestsRouter);
app.use("/api/stock-notifications", stockNotificationsRouter);
app.use("/api/email-templates", emailTemplatesRouter);
app.use("/api/order-statuses", orderStatusesRouter);
app.use("/api/vin-decode", vinDecodeRouter);
app.use("/api/hero-slides", heroSlidesRouter);
app.use("/api/collections", collectionsRouter);
app.use("/api/special-offers", specialOffersRouter);
app.use("/api/homepage-sections", homepageSectionsRouter);
app.use("/api/bulk-discounts", bulkDiscountsRouter);
app.use("/api/bulk-discount-events", bulkDiscountEventsRouter);
app.use("/api/promo-codes", promoCodesRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/compatibility", compatibilityRouter);
app.use("/api/products/:productId/recommendations", productRecommendationsRouter);
app.use("/api/recommendations", recommendationsRouter);
app.use("/api/newsletter", newsletterRouter);
app.use("/api/newsletter-campaigns", newsletterCampaignsRouter);
app.use("/api/fraud", fraudRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/analytics", analyticsRouter);
app.use("/api/team-members", teamMembersRouter);
app.use("/api/gallery-images", galleryImagesRouter);
app.use("/api/drive-menu", driveMenuRouter);
app.use("/api/special-order-items", specialOrderItemsRouter);
app.use("/api/banks", banksRouter);
app.use("/api/media", mediaRouter);
app.use("/api/share-image", shareImageRouter);
app.use("/api/slug-redirects", slugRedirectsRouter);
app.use("/api/faq", faqRouter);
app.use("/api/vacancies", vacanciesRouter);
app.use("/api/service-types", serviceTypesRouter);
app.use("/api/service-records", serviceRecordsRouter);
app.use("/api/sessions", sessionsRouter);
app.use("/api/visitors", visitorsRouter);
app.use("/api/whatsapp-chat", whatsappChatRouter);

// registerPath() calls above already ran as a side effect of importing the
// routers, so the registry is fully populated by the time this generates.
const openApiDocument = generateOpenApiDocument();

app.use(
  "/api/docs",
  requireAuth,
  requireRole(ROLES.ADMIN),
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "script-src": ["'self'", "'unsafe-inline'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        // Same backendIsHttps gate as the global helmet() call above — this
        // page (Swagger UI) loads its own JS/CSS from this same response's
        // origin, so it's just as exposed to the upgrade-insecure-requests
        // bug on a plain-HTTP deployment.
        ...(backendIsHttps ? {} : { "upgrade-insecure-requests": null }),
      },
    },
  }),
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument),
);
app.get("/api/openapi.json", requireAuth, requireRole(ROLES.ADMIN), (_req, res) => {
  res.status(200).json(openApiDocument);
});

app.use(errorMiddleware);
