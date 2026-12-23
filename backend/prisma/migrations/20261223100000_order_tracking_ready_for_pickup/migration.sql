-- Courier tracking number on orders + a "ready for pickup" status for PICKUP
-- orders (with its customer email). Additive only.
ALTER TABLE "dbo"."Order" ADD COLUMN "trackingNumber" TEXT;

ALTER TYPE "dbo"."EmailTemplateKey" ADD VALUE IF NOT EXISTS 'ORDER_READY_FOR_PICKUP';

-- Slot READY_FOR_PICKUP right after SHIPPED (the same lifecycle step, for
-- PICKUP orders): shift everything after SHIPPED down by one first.
UPDATE "cla"."OrderStatus"
SET "sortOrder" = "sortOrder" + 1
WHERE "sortOrder" > (SELECT "sortOrder" FROM "cla"."OrderStatus" WHERE "key" = 'SHIPPED')
  AND NOT EXISTS (SELECT 1 FROM "cla"."OrderStatus" WHERE "key" = 'READY_FOR_PICKUP');

INSERT INTO "cla"."OrderStatus" ("key", "nameKa", "nameEn", "nameRu", "sortOrder")
SELECT 'READY_FOR_PICKUP', 'მზადაა გასატანად', 'Ready for pickup', 'Готов к выдаче', "sortOrder" + 1
FROM "cla"."OrderStatus"
WHERE "key" = 'SHIPPED'
ON CONFLICT ("key") DO NOTHING;
