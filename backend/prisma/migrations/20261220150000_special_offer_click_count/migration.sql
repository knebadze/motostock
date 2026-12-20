-- Special offers: storefront click counter, shown in the admin list.
ALTER TABLE "dbo"."SpecialOffer" ADD COLUMN "clickCount" INTEGER NOT NULL DEFAULT 0;
