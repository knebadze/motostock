-- Collection rules: brands per category row (see the Collection model).
ALTER TABLE "dbo"."CollectionCategory" ADD COLUMN "brandIds" INTEGER[] NOT NULL DEFAULT '{}';

-- Keep existing collections' meaning: categories AND brands used to be
-- combined, so a collection with both now gets its brands on every
-- category row, and its brand list (which would otherwise mean "these
-- brands in every category") is cleared.
UPDATE "dbo"."CollectionCategory" cc
SET "brandIds" = sub.ids
FROM (
  SELECT "collectionId", array_agg("productBrandId" ORDER BY "productBrandId") AS ids
  FROM "dbo"."CollectionProductBrand"
  GROUP BY "collectionId"
) sub
WHERE cc."collectionId" = sub."collectionId";

DELETE FROM "dbo"."CollectionProductBrand" b
WHERE EXISTS (SELECT 1 FROM "dbo"."CollectionCategory" c WHERE c."collectionId" = b."collectionId");
