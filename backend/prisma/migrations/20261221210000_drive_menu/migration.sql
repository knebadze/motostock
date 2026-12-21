-- The Drive café's menu (/drive page), managed in the admin. Additive only.
CREATE TABLE "dbo"."DriveMenuItem" (
    "id" SERIAL NOT NULL,
    "nameKa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveMenuItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DriveMenuItem_isActive_sortOrder_idx" ON "dbo"."DriveMenuItem"("isActive", "sortOrder");
