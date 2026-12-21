-- At most one primary garage vehicle per user, enforced by the database:
-- garage.repository.ts's setPrimary / ensurePrimary keep it so, but two
-- requests at the same moment (two tabs) could each leave one set. Partial
-- unique index — like the owner XOR CHECKs, migration-only (Prisma's schema
-- has no syntax for a WHERE on an index).

-- Existing duplicates (if any): keep the newest primary per user.
UPDATE "dbo"."GarageVehicle" AS g
SET "isPrimary" = false
WHERE g."isPrimary" = true
  AND g."id" <> (
    SELECT keep."id"
    FROM "dbo"."GarageVehicle" AS keep
    WHERE keep."userId" = g."userId" AND keep."isPrimary" = true
    ORDER BY keep."createdAt" DESC, keep."id" DESC
    LIMIT 1
  );

CREATE UNIQUE INDEX "GarageVehicle_userId_primary_key"
  ON "dbo"."GarageVehicle" ("userId")
  WHERE "isPrimary" = true;
