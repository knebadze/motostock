-- An overdue last-unit check is no longer auto-cancelled: staff are alerted
-- once (email + WhatsApp), stamped here.
ALTER TABLE "dbo"."Order" ADD COLUMN "stockVerificationAlertedAt" TIMESTAMP(3);

-- Units staff found missing from the shelf while FINA still counts them
-- (see fina-sync.repository.ts's applyFinaAvailability): kept off the site
-- until FINA's own number drops by as much.
ALTER TABLE "dbo"."ProductVariant" ADD COLUMN "finaHeldQuantity" INTEGER NOT NULL DEFAULT 0;

ALTER TYPE "dbo"."EmailTemplateKey" ADD VALUE IF NOT EXISTS 'STOCK_VERIFICATION_OVERDUE_ADMIN';

-- Auto-cancel reason no longer used (only removed if nothing references it).
DELETE FROM "cla"."CancellationReason" cr
WHERE cr."key" = 'VERIFICATION_TIMEOUT'
  AND NOT EXISTS (SELECT 1 FROM "dbo"."Order" o WHERE o."cancellationReasonId" = cr.id);
