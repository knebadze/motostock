-- Hero slides: optional phone-only image (null = phones use imageUrl).
ALTER TABLE "dbo"."HeroSlide" ADD COLUMN "mobileImageUrl" TEXT;
