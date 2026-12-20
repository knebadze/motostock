-- Categories shown as "regular maintenance" on the garage pages (parts that
-- fit the customer's vehicle). Off by default — the admin flags them.
ALTER TABLE "cla"."Category" ADD COLUMN "isGarageEssential" BOOLEAN NOT NULL DEFAULT false;
