-- "Recommended for you" repurchase rule per category (see Category.repurchaseAfterDays).
ALTER TABLE "cla"."Category" ADD COLUMN "repurchaseAfterDays" INTEGER;

ALTER TABLE "cla"."Category"
  ADD CONSTRAINT "Category_repurchaseAfterDays_nonnegative" CHECK ("repurchaseAfterDays" IS NULL OR "repurchaseAfterDays" >= 0);

-- Starting values for the seeded catalog (admin-editable afterwards).
-- Helmets: one group (any helmet blocks the other helmet types); each
-- helmet accessory is its own group.
UPDATE "cla"."Category" SET "repurchaseAfterDays" = 0
  WHERE "slug" IN ('helmets', 'helmet-accessories', 'intercoms', 'helmet-visor', 'pinlock', 'balaclavas', 'goggles', 'helmet-decor');
-- Consumables: offered again after a typical replacement interval.
UPDATE "cla"."Category" SET "repurchaseAfterDays" = 60
  WHERE "slug" IN ('chain-cleaners', 'chain-lubes');
UPDATE "cla"."Category" SET "repurchaseAfterDays" = 90
  WHERE "slug" IN ('engine-oil', 'oil-filters');
UPDATE "cla"."Category" SET "repurchaseAfterDays" = 180
  WHERE "slug" IN ('air-filters', 'spark-plugs', 'brake-pads', 'engine-cleaners', 'fuel-system-cleaners', 'leather-cleaners', 'helmet-care');
UPDATE "cla"."Category" SET "repurchaseAfterDays" = 365
  WHERE "slug" IN ('fork-oil', 'cooling-system-cleaners', 'antifreeze', 'chains-sprockets', 'clutch-plates', 'motorcycle-tires', 'atv-tires', 'kick-scooter-tires', 'trike-tires');
UPDATE "cla"."Category" SET "repurchaseAfterDays" = 730
  WHERE "slug" IN ('batteries');
