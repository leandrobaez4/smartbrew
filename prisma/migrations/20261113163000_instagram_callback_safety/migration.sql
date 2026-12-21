BEGIN;

LOCK TABLE "InstagramConnection", "ReviewPublication" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "InstagramConnection") THEN
    RAISE EXCEPTION 'Instagram callback safety migration requires zero legacy InstagramConnection rows; disconnect or backfill them first';
  END IF;
  IF EXISTS (SELECT 1 FROM "ReviewPublication") THEN
    RAISE EXCEPTION 'Instagram callback safety migration requires zero legacy ReviewPublication rows; review and remove or migrate them first';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "InstagramAuthorizationGuard" (
  "metaSubjectIdHash" TEXT NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InstagramAuthorizationGuard_pkey" PRIMARY KEY ("metaSubjectIdHash")
);

ALTER TABLE "InstagramConnection"
  ADD COLUMN IF NOT EXISTS "metaSubjectIdHash" TEXT,
  ADD COLUMN IF NOT EXISTS "authorizedAt" TIMESTAMP(3);

UPDATE "InstagramConnection"
SET "authorizedAt" = "updatedAt"
WHERE "authorizedAt" IS NULL;

ALTER TABLE "InstagramConnection"
  ALTER COLUMN "metaSubjectIdHash" SET NOT NULL,
  ALTER COLUMN "authorizedAt" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "authorizedAt" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "InstagramConnection_metaSubjectIdHash_key"
  ON "InstagramConnection"("metaSubjectIdHash");

ALTER TABLE "ReviewPublication"
  ADD COLUMN IF NOT EXISTS "metaSubjectIdHash" TEXT,
  ADD COLUMN IF NOT EXISTS "authorizationStartedAt" TIMESTAMP(3);

ALTER TABLE "ReviewPublication"
  ALTER COLUMN "metaSubjectIdHash" SET NOT NULL,
  ALTER COLUMN "authorizationStartedAt" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "ReviewPublication_metaSubjectIdHash_idx"
  ON "ReviewPublication"("metaSubjectIdHash");

CREATE TABLE IF NOT EXISTS "InstagramDataDeletionReceipt" (
  "requestHash" TEXT NOT NULL,
  "confirmationCode" TEXT NOT NULL,
  "matchedData" BOOLEAN,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InstagramDataDeletionReceipt_pkey" PRIMARY KEY ("requestHash")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InstagramDataDeletionReceipt_confirmationCode_key"
  ON "InstagramDataDeletionReceipt"("confirmationCode");

COMMIT;
