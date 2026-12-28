-- Admin-managed page galleries (see prisma/models/gallery-image.prisma).
CREATE TABLE "dbo"."GalleryImage" (
    "id" SERIAL NOT NULL,
    "page" VARCHAR(40) NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GalleryImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GalleryImage_page_isActive_sortOrder_idx" ON "dbo"."GalleryImage"("page", "isActive", "sortOrder");
