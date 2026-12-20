-- Garage: the customer's primary vehicle (at most one per user, enforced in
-- garage.service.ts). Existing garages get their newest vehicle as primary,
-- matching what the service does for every garage from now on.
ALTER TABLE "dbo"."GarageVehicle" ADD COLUMN "isPrimary" BOOLEAN NOT NULL DEFAULT false;

UPDATE "dbo"."GarageVehicle" AS g
SET "isPrimary" = true
FROM (
  SELECT DISTINCT ON ("userId") "id"
  FROM "dbo"."GarageVehicle"
  ORDER BY "userId", "createdAt" DESC, "id" DESC
) AS newest
WHERE g."id" = newest."id";
