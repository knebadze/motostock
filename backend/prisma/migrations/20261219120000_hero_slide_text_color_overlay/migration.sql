-- Hero slides: admin-picked text color (null = default white) and the dark
-- image overlay's strength (0–100; 70 = the previous fixed look, so existing
-- slides render unchanged).
ALTER TABLE "dbo"."HeroSlide" ADD COLUMN "textColor" VARCHAR(7);
ALTER TABLE "dbo"."HeroSlide" ADD COLUMN "overlayOpacity" INTEGER NOT NULL DEFAULT 70;
