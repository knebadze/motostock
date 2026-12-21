-- Admin-chosen banner text sizes (hero slide title/subtitle, special offer
-- title/highlight). AUTO keeps the storefront's existing default sizing.
CREATE TYPE "dbo"."TextSize" AS ENUM ('AUTO', 'SMALL', 'MEDIUM', 'LARGE');

ALTER TABLE "dbo"."HeroSlide"
  ADD COLUMN "titleSize" "dbo"."TextSize" NOT NULL DEFAULT 'AUTO',
  ADD COLUMN "subtitleSize" "dbo"."TextSize" NOT NULL DEFAULT 'AUTO';

ALTER TABLE "dbo"."SpecialOffer"
  ADD COLUMN "titleSize" "dbo"."TextSize" NOT NULL DEFAULT 'AUTO',
  ADD COLUMN "highlightSize" "dbo"."TextSize" NOT NULL DEFAULT 'AUTO';
