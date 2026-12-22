CREATE TABLE "FlowContact" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "instagramScopedId" TEXT NOT NULL,
  "authorizationAt" TIMESTAMP(3) NOT NULL,
  "displayName" TEXT,
  "notes" TEXT NOT NULL DEFAULT '',
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "fields" JSONB NOT NULL DEFAULT '{}',
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "unread" BOOLEAN NOT NULL DEFAULT true,
  "automationPaused" BOOLEAN NOT NULL DEFAULT false,
  "assignedMemberId" TEXT,
  "lastInboundAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FlowContact_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FlowContact_connectionId_instagramScopedId_authorizationAt_key" ON "FlowContact"("connectionId", "instagramScopedId", "authorizationAt");
CREATE INDEX "FlowContact_connectionId_authorizationAt_lastInboundAt_idx" ON "FlowContact"("connectionId", "authorizationAt", "lastInboundAt");
ALTER TABLE "FlowContact" ADD CONSTRAINT "FlowContact_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FlowInboxMessage" (
  "id" TEXT NOT NULL,
  "contactId" TEXT NOT NULL,
  "authorizationAt" TIMESTAMP(3) NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "origin" TEXT NOT NULL,
  "text" TEXT,
  "status" TEXT NOT NULL,
  "eventId" TEXT,
  "metaMessageId" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FlowInboxMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FlowInboxMessage_contactId_sourceKey_key" ON "FlowInboxMessage"("contactId", "sourceKey");
CREATE INDEX "FlowInboxMessage_contactId_occurredAt_idx" ON "FlowInboxMessage"("contactId", "occurredAt");
CREATE INDEX "FlowInboxMessage_eventId_idx" ON "FlowInboxMessage"("eventId");
CREATE INDEX "FlowInboxMessage_createdAt_idx" ON "FlowInboxMessage"("createdAt");
CREATE INDEX "FlowInboxMessage_status_updatedAt_idx" ON "FlowInboxMessage"("status", "updatedAt");
ALTER TABLE "FlowInboxMessage" ADD CONSTRAINT "FlowInboxMessage_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "FlowContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowInboxMessage" ADD CONSTRAINT "FlowInboxMessage_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "InstagramAutomationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill only recent, attributable direct messages. Commenter IDs and
-- deleted events are deliberately excluded; they cannot establish a DM identity.
INSERT INTO "FlowContact" ("id", "connectionId", "instagramScopedId", "authorizationAt", "lastInboundAt", "createdAt", "updatedAt")
SELECT 'fc_' || md5(concat_ws(':', "connectionId", "senderId", "authorizationAt"::text)), "connectionId", "senderId", "authorizationAt", max("occurredAt"), min("createdAt"), CURRENT_TIMESTAMP
FROM "InstagramAutomationEvent"
WHERE "kind" = 'DM' AND "senderId" IS NOT NULL AND "status" <> 'DELETED' AND "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '30 days'
GROUP BY "connectionId", "senderId", "authorizationAt"
ON CONFLICT ("connectionId", "instagramScopedId", "authorizationAt") DO NOTHING;

INSERT INTO "FlowInboxMessage" ("id", "contactId", "authorizationAt", "sourceKey", "direction", "origin", "text", "status", "eventId", "metaMessageId", "occurredAt", "createdAt", "updatedAt")
SELECT 'fim_' || md5(e."id" || ':IN'), c."id", e."authorizationAt", 'event:' || e."id" || ':IN', 'IN', 'INSTAGRAM', e."text", 'RECEIVED', e."id", e."externalId", e."occurredAt", e."createdAt", e."updatedAt"
FROM "InstagramAutomationEvent" e JOIN "FlowContact" c ON c."connectionId" = e."connectionId" AND c."instagramScopedId" = e."senderId" AND c."authorizationAt" = e."authorizationAt"
WHERE e."kind" = 'DM' AND e."status" <> 'DELETED' AND e."createdAt" >= CURRENT_TIMESTAMP - INTERVAL '30 days'
ON CONFLICT ("contactId", "sourceKey") DO NOTHING;

INSERT INTO "FlowInboxMessage" ("id", "contactId", "authorizationAt", "sourceKey", "direction", "origin", "text", "status", "eventId", "metaMessageId", "occurredAt", "createdAt", "updatedAt")
SELECT 'fim_' || md5(e."id" || ':OUT'), c."id", e."authorizationAt", 'event:' || e."id" || ':OUT', 'OUT', CASE WHEN e."responseText" LIKE 'Respuesta automática:%' THEN 'AUTOMATION' ELSE 'HUMAN' END, e."responseText", e."status", e."id", e."messageId", e."updatedAt", e."createdAt", e."updatedAt"
FROM "InstagramAutomationEvent" e JOIN "FlowContact" c ON c."connectionId" = e."connectionId" AND c."instagramScopedId" = e."senderId" AND c."authorizationAt" = e."authorizationAt"
WHERE e."kind" = 'DM' AND e."status" IN ('PROCESSING','SENT','FAILED','UNCERTAIN') AND e."responseText" IS NOT NULL AND e."createdAt" >= CURRENT_TIMESTAMP - INTERVAL '30 days'
ON CONFLICT ("contactId", "sourceKey") DO NOTHING;
