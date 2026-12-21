-- Top-level category Georgian names (client request 2026-12-22); same
-- names as prisma/seed.ts, so existing databases match without re-seeding.
UPDATE "cla"."Category" SET "nameKa" = 'ჩაფხუტები' WHERE "slug" = 'helmets';
UPDATE "cla"."Category" SET "nameKa" = 'ეკიპირება' WHERE "slug" = 'gear';
UPDATE "cla"."Category" SET "nameKa" = 'ნაწილები' WHERE "slug" = 'parts';
UPDATE "cla"."Category" SET "nameKa" = 'ტრანსპორტი' WHERE "slug" = 'transport';
