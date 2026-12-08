-- Effective role per admin session.
-- A DEVELOPER account signs in as ADMIN with its normal password and as DEVELOPER only with its
-- separate developer credential, so the role must live on the session, not only on the account.

-- 1. Add nullable so existing rows survive.
ALTER TABLE "AdminSession" ADD COLUMN "role" "AdminRole";

-- 2. Backfill existing sessions with least privilege: DEVELOPER accounts get ADMIN sessions
--    (they never proved the developer credential), other accounts keep their own role.
UPDATE "AdminSession" AS s
SET "role" = CASE WHEN u."role" = 'DEVELOPER' THEN 'ADMIN'::"AdminRole" ELSE u."role" END
FROM "AdminUser" AS u
WHERE u."id" = s."adminId";

-- 3. Enforce for all future sessions.
ALTER TABLE "AdminSession" ALTER COLUMN "role" SET NOT NULL;
