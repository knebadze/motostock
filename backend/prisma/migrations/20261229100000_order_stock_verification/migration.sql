-- Last-unit stock verification (see Order.needsStockVerification).
ALTER TABLE "dbo"."Order" ADD COLUMN "needsStockVerification" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "dbo"."Order" ADD COLUMN "stockVerifiedAt" TIMESTAMP(3);
CREATE INDEX "Order_needsStockVerification_stockVerifiedAt_idx" ON "dbo"."Order"("needsStockVerification", "stockVerifiedAt");

ALTER TABLE "dbo"."OrderItem" ADD COLUMN "lastUnitAtOrder" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "dbo"."OrderItem" ADD COLUMN "missingAtVerification" BOOLEAN NOT NULL DEFAULT false;

-- Customer email for "checked the shelf, it isn't there".
ALTER TYPE "dbo"."EmailTemplateKey" ADD VALUE IF NOT EXISTS 'ORDER_OUT_OF_STOCK';

-- Reason recorded by the auto-cancel sweep (also in prisma/seed.ts).
INSERT INTO "cla"."CancellationReason" ("key", "nameKa", "nameEn", "nameRu")
VALUES ('VERIFICATION_TIMEOUT', 'ვადაში ვერ დადასტურდა', 'Not confirmed in time', 'Не подтверждён вовремя')
ON CONFLICT ("key") DO NOTHING;
