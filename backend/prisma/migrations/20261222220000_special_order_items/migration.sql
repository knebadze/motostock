-- Product types orderable via /special-order, managed in the admin. Additive only.
CREATE TABLE "dbo"."SpecialOrderItem" (
    "id" SERIAL NOT NULL,
    "nameKa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "descriptionKa" TEXT,
    "descriptionEn" TEXT,
    "descriptionRu" TEXT,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpecialOrderItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SpecialOrderItem_isActive_sortOrder_idx" ON "dbo"."SpecialOrderItem"("isActive", "sortOrder");
