-- Optional own end date for hero slides.
ALTER TABLE "dbo"."HeroSlide" ADD COLUMN "endDate" TIMESTAMP(3);

-- Daily job that switches off expired slides and collections.
ALTER TYPE "dbo"."ScheduledJobKey" ADD VALUE 'DAILY_DEACTIVATE_EXPIRED';
