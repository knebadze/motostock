-- Special offers (special-offer.prisma): time-limited homepage promo banners
-- for the new SPECIAL_OFFERS section, plus their prune job. Additive only.

-- CreateEnum
CREATE TYPE "dbo"."SpecialOfferLinkType" AS ENUM ('CUSTOM', 'COLLECTION', 'BULK_EVENT', 'PROMO_CODE', 'SALE');

-- AlterEnum
ALTER TYPE "dbo"."HomepageSectionType" ADD VALUE 'SPECIAL_OFFERS';

-- AlterEnum
ALTER TYPE "dbo"."ScheduledJobKey" ADD VALUE 'DAILY_PRUNE_EXPIRED_SPECIAL_OFFERS';

-- CreateTable
CREATE TABLE "dbo"."SpecialOffer" (
    "id" SERIAL NOT NULL,
    "titleKa" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleRu" TEXT NOT NULL,
    "highlightKa" TEXT,
    "highlightEn" TEXT,
    "highlightRu" TEXT,
    "buttonLabelKa" TEXT NOT NULL,
    "buttonLabelEn" TEXT NOT NULL,
    "buttonLabelRu" TEXT NOT NULL,
    "imageUrl" TEXT,
    "wideImageUrl" TEXT,
    "backgroundColor" VARCHAR(7) NOT NULL DEFAULT '#14213d',
    "titleColor" VARCHAR(7) NOT NULL DEFAULT '#ffffff',
    "highlightColor" VARCHAR(7) NOT NULL DEFAULT '#ffdc00',
    "buttonColor" VARCHAR(7) NOT NULL DEFAULT '#ffffff',
    "linkType" "dbo"."SpecialOfferLinkType" NOT NULL,
    "customLink" TEXT,
    "collectionId" INTEGER,
    "bulkDiscountEventId" INTEGER,
    "promoCodeId" INTEGER,
    "categoryId" INTEGER,
    "productBrandId" INTEGER,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpecialOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SpecialOffer_endDate_idx" ON "dbo"."SpecialOffer"("endDate");

-- CreateIndex
CREATE INDEX "SpecialOffer_collectionId_idx" ON "dbo"."SpecialOffer"("collectionId");

-- CreateIndex
CREATE INDEX "SpecialOffer_bulkDiscountEventId_idx" ON "dbo"."SpecialOffer"("bulkDiscountEventId");

-- CreateIndex
CREATE INDEX "SpecialOffer_promoCodeId_idx" ON "dbo"."SpecialOffer"("promoCodeId");

-- CreateIndex
CREATE INDEX "SpecialOffer_categoryId_idx" ON "dbo"."SpecialOffer"("categoryId");

-- CreateIndex
CREATE INDEX "SpecialOffer_productBrandId_idx" ON "dbo"."SpecialOffer"("productBrandId");

-- AddForeignKey
ALTER TABLE "dbo"."SpecialOffer" ADD CONSTRAINT "SpecialOffer_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "dbo"."Collection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."SpecialOffer" ADD CONSTRAINT "SpecialOffer_bulkDiscountEventId_fkey" FOREIGN KEY ("bulkDiscountEventId") REFERENCES "dbo"."BulkDiscountEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."SpecialOffer" ADD CONSTRAINT "SpecialOffer_promoCodeId_fkey" FOREIGN KEY ("promoCodeId") REFERENCES "dbo"."PromoCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."SpecialOffer" ADD CONSTRAINT "SpecialOffer_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "cla"."Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."SpecialOffer" ADD CONSTRAINT "SpecialOffer_productBrandId_fkey" FOREIGN KEY ("productBrandId") REFERENCES "cla"."ProductBrand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

