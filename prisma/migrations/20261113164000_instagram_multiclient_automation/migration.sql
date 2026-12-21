BEGIN;

ALTER TABLE "InstagramConnection"
  ADD COLUMN "grantedScopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "webhookSubscribed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "automationEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "InstagramAutomationRule" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "keyword" TEXT NOT NULL,
  "responseText" TEXT NOT NULL,
  "publicReplyText" TEXT,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InstagramAutomationRule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InstagramAutomationRule_connectionId_fkey" FOREIGN KEY ("connectionId")
    REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "InstagramAutomationRule_connectionId_kind_keyword_key"
  ON "InstagramAutomationRule"("connectionId", "kind", "keyword");

CREATE TABLE "InstagramAutomationEvent" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "externalId" TEXT NOT NULL,
  "authorizationAt" TIMESTAMP(3) NOT NULL,
  "senderId" TEXT,
  "mediaId" TEXT,
  "text" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "responseText" TEXT,
  "messageId" TEXT,
  "publicReplyStatus" TEXT,
  "errorCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InstagramAutomationEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InstagramAutomationEvent_connectionId_fkey" FOREIGN KEY ("connectionId")
    REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "InstagramAutomationEvent_connectionId_kind_externalId_key"
  ON "InstagramAutomationEvent"("connectionId", "kind", "externalId");
CREATE INDEX "InstagramAutomationEvent_connectionId_createdAt_idx"
  ON "InstagramAutomationEvent"("connectionId", "createdAt");
CREATE INDEX "InstagramAutomationEvent_createdAt_idx"
  ON "InstagramAutomationEvent"("createdAt");
CREATE INDEX "InstagramAutomationEvent_status_updatedAt_idx"
  ON "InstagramAutomationEvent"("status", "updatedAt");
CREATE INDEX "InstagramAutomationEvent_status_occurredAt_idx"
  ON "InstagramAutomationEvent"("status", "occurredAt");

COMMIT;
