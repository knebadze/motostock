-- Staff requests inbox: an explicit request type (it was only implied by the
-- title prefix) and an "in progress" status between OPEN and RESOLVED.
CREATE TYPE "dbo"."CallbackRequestKind" AS ENUM ('LISTING_CALLBACK', 'WORKSHOP', 'TOW_TRUCK', 'SPECIAL_ORDER');

ALTER TABLE "dbo"."CallbackRequest"
  ADD COLUMN "kind" "dbo"."CallbackRequestKind" NOT NULL DEFAULT 'LISTING_CALLBACK';

-- Backfill from the title prefixes every create path has always written
-- (callback-requests.service.ts).
UPDATE "dbo"."CallbackRequest" SET "kind" = 'WORKSHOP' WHERE "itemTitle" LIKE 'სახელოსნო — %';
UPDATE "dbo"."CallbackRequest" SET "kind" = 'TOW_TRUCK' WHERE "itemTitle" LIKE 'ევაკუატორი — %';
UPDATE "dbo"."CallbackRequest" SET "kind" = 'SPECIAL_ORDER' WHERE "itemTitle" LIKE 'გამოწერა — %';

-- Every create path sets it explicitly from now on.
ALTER TABLE "dbo"."CallbackRequest" ALTER COLUMN "kind" DROP DEFAULT;

CREATE INDEX "CallbackRequest_kind_status_createdAt_idx" ON "dbo"."CallbackRequest"("kind", "status", "createdAt");

ALTER TYPE "dbo"."CallbackRequestStatus" ADD VALUE IF NOT EXISTS 'IN_PROGRESS' BEFORE 'RESOLVED';
