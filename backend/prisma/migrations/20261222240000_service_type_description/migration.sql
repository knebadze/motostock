-- What each workshop service includes, shown expandable on /service. Additive only.
ALTER TABLE "dbo"."ServiceType" ADD COLUMN "descriptionKa" TEXT;
ALTER TABLE "dbo"."ServiceType" ADD COLUMN "descriptionEn" TEXT;
ALTER TABLE "dbo"."ServiceType" ADD COLUMN "descriptionRu" TEXT;
