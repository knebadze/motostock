-- Homepage CATEGORIES section: admin-picked categories (any depth), in
-- display order. Empty (the default) keeps the old top-level behavior.
ALTER TABLE "dbo"."HomepageSection" ADD COLUMN "categoryIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
