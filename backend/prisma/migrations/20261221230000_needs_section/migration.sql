-- "შეარჩიე საჭიროების მიხედვით": collections double as "needs" pages, with
-- an optional YouTube video (its id), and a new homepage section listing the
-- admin-picked collections as cards, in order. Additive only.
ALTER TYPE "dbo"."HomepageSectionType" ADD VALUE 'NEEDS';

ALTER TABLE "dbo"."Collection" ADD COLUMN "youtubeVideoId" VARCHAR(11);

ALTER TABLE "dbo"."HomepageSection" ADD COLUMN "collectionIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
