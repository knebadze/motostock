-- Collection: "only discounted products" rule and the highlighted header
-- link (see the Collection model).
ALTER TABLE "dbo"."Collection"
  ADD COLUMN "onSaleOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "showInHeader" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "headerColor" VARCHAR(7);
