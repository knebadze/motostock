-- Immediate "last unit sold online, set it aside" email to shop staff.
ALTER TYPE "dbo"."EmailTemplateKey" ADD VALUE IF NOT EXISTS 'LAST_UNIT_ORDER_ADMIN';
