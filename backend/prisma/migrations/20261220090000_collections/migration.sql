-- Product collections (collection.prisma): a curated product set with its own
-- page and an optional COLLECTION hero slide, plus the prune job that deletes
-- expired ones. Additive only — no existing row changes.
-- AlterEnum
ALTER TYPE "dbo"."HeroSlideType" ADD VALUE 'COLLECTION';

-- AlterEnum
ALTER TYPE "dbo"."ScheduledJobKey" ADD VALUE 'DAILY_PRUNE_EXPIRED_COLLECTIONS';

-- AlterTable
ALTER TABLE "dbo"."HeroSlide" ADD COLUMN     "collectionId" INTEGER;

-- CreateTable
CREATE TABLE "dbo"."Collection" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "nameKa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "descriptionKa" TEXT,
    "descriptionEn" TEXT,
    "descriptionRu" TEXT,
    "imageUrl" TEXT,
    "mobileImageUrl" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "newSince" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dbo"."CollectionCategory" (
    "collectionId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,

    CONSTRAINT "CollectionCategory_pkey" PRIMARY KEY ("collectionId","categoryId")
);

-- CreateTable
CREATE TABLE "dbo"."CollectionProductBrand" (
    "collectionId" INTEGER NOT NULL,
    "productBrandId" INTEGER NOT NULL,

    CONSTRAINT "CollectionProductBrand_pkey" PRIMARY KEY ("collectionId","productBrandId")
);

-- CreateTable
CREATE TABLE "dbo"."CollectionProduct" (
    "collectionId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionProduct_pkey" PRIMARY KEY ("collectionId","productId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Collection_slug_key" ON "dbo"."Collection"("slug");

-- CreateIndex
CREATE INDEX "Collection_endDate_idx" ON "dbo"."Collection"("endDate");

-- CreateIndex
CREATE INDEX "CollectionCategory_categoryId_idx" ON "dbo"."CollectionCategory"("categoryId");

-- CreateIndex
CREATE INDEX "CollectionProductBrand_productBrandId_idx" ON "dbo"."CollectionProductBrand"("productBrandId");

-- CreateIndex
CREATE INDEX "CollectionProduct_productId_idx" ON "dbo"."CollectionProduct"("productId");

-- CreateIndex
CREATE INDEX "HeroSlide_collectionId_idx" ON "dbo"."HeroSlide"("collectionId");

-- AddForeignKey
ALTER TABLE "dbo"."CollectionCategory" ADD CONSTRAINT "CollectionCategory_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "dbo"."Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."CollectionCategory" ADD CONSTRAINT "CollectionCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "cla"."Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."CollectionProductBrand" ADD CONSTRAINT "CollectionProductBrand_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "dbo"."Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."CollectionProductBrand" ADD CONSTRAINT "CollectionProductBrand_productBrandId_fkey" FOREIGN KEY ("productBrandId") REFERENCES "cla"."ProductBrand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."CollectionProduct" ADD CONSTRAINT "CollectionProduct_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "dbo"."Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."CollectionProduct" ADD CONSTRAINT "CollectionProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "dbo"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dbo"."HeroSlide" ADD CONSTRAINT "HeroSlide_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "dbo"."Collection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

