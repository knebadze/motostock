-- Special-order requests (the /special-order page's form) reuse the
-- callback-request inbox: what the customer wants ordered — a product link
-- or code — and up to 3 photos of it. Additive only.
ALTER TABLE "dbo"."CallbackRequest" ADD COLUMN "productLink" TEXT;
ALTER TABLE "dbo"."CallbackRequest" ADD COLUMN "imageUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
