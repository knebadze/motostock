-- Storefront click counters for special offers and hero slides, shown in
-- the admin lists. Additive only.
ALTER TABLE "dbo"."SpecialOffer" ADD COLUMN "clickCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "dbo"."HeroSlide" ADD COLUMN "clickCount" INTEGER NOT NULL DEFAULT 0;
