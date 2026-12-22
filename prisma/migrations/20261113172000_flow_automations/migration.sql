BEGIN;
CREATE TABLE "FlowAutomation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "connectionId" TEXT NOT NULL REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "draft" JSONB NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "publishedVersionId" TEXT UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "FlowAutomation_connectionId_enabled_idx" ON "FlowAutomation"("connectionId", "enabled");
CREATE TABLE "FlowVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "automationId" TEXT NOT NULL REFERENCES "FlowAutomation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "number" INTEGER NOT NULL,
  "graph" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "FlowVersion_automationId_number_key" ON "FlowVersion"("automationId", "number");
ALTER TABLE "FlowAutomation" ADD CONSTRAINT "FlowAutomation_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "FlowVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "FlowRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "automationId" TEXT NOT NULL REFERENCES "FlowAutomation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "versionId" TEXT NOT NULL REFERENCES "FlowVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "connectionId" TEXT NOT NULL REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sourceEventId" TEXT NOT NULL UNIQUE,
  "currentEventId" TEXT NOT NULL UNIQUE,
  "participantId" TEXT,
  "authorizationAt" TIMESTAMP(3) NOT NULL,
  "lastInteractionAt" TIMESTAMP(3) NOT NULL,
  "currentNode" TEXT,
  "lastText" TEXT,
  "status" TEXT NOT NULL DEFAULT 'READY',
  "dueAt" TIMESTAMP(3),
  "sequence" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "FlowRun_connectionId_participantId_authorizationAt_status_idx" ON "FlowRun"("connectionId", "participantId", "authorizationAt", "status");
CREATE INDEX "FlowRun_status_dueAt_idx" ON "FlowRun"("status", "dueAt");
CREATE INDEX "FlowRun_connectionId_createdAt_idx" ON "FlowRun"("connectionId", "createdAt");
CREATE TABLE "FlowStepRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "runId" TEXT NOT NULL REFERENCES "FlowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "nodeId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "metaMessageId" TEXT,
  "errorCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "FlowStepRun_runId_sequence_key" ON "FlowStepRun"("runId", "sequence");
CREATE INDEX "FlowStepRun_runId_status_idx" ON "FlowStepRun"("runId", "status");
COMMIT;
