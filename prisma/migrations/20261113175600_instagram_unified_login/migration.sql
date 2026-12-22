ALTER TABLE "InstagramConnection"
  ADD COLUMN "loginType" TEXT NOT NULL DEFAULT 'INSTAGRAM',
  ADD COLUMN "clientBusinessId" TEXT,
  ADD COLUMN "loginConfigId" TEXT,
  ADD COLUMN "unifiedSubjectIdHash" TEXT,
  ADD COLUMN "legacyAuthorizationEndedAt" TIMESTAMP(3);

CREATE INDEX "InstagramConnection_unifiedSubjectIdHash_idx" ON "InstagramConnection"("unifiedSubjectIdHash");
