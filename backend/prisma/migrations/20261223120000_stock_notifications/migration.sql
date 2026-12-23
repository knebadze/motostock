-- "Notify me when it's back in stock": one row per (variant, email) until
-- the alert is sent (then deleted). Additive only.
CREATE TABLE "dbo"."StockNotification" (
    "id" SERIAL NOT NULL,
    "productVariantId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StockNotification_productVariantId_email_key" ON "dbo"."StockNotification"("productVariantId", "email");
CREATE INDEX "StockNotification_email_idx" ON "dbo"."StockNotification"("email");
CREATE INDEX "StockNotification_createdAt_idx" ON "dbo"."StockNotification"("createdAt");

ALTER TABLE "dbo"."StockNotification" ADD CONSTRAINT "StockNotification_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "dbo"."ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TYPE "dbo"."EmailTemplateKey" ADD VALUE IF NOT EXISTS 'BACK_IN_STOCK';
