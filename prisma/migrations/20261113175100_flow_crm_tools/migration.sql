ALTER TABLE "FlowContact" ADD COLUMN "reminderAt" TIMESTAMP(3);
CREATE INDEX "FlowContact_connectionId_authorizationAt_reminderAt_idx" ON "FlowContact"("connectionId", "authorizationAt", "reminderAt");
CREATE TABLE "FlowContactSegment" (
  "id" TEXT PRIMARY KEY,
  "connectionId" TEXT NOT NULL,
  "authorizationAt" TIMESTAMP(3) NOT NULL,
  "name" TEXT NOT NULL,
  "conditions" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "FlowContactSegment_connectionId_authorizationAt_name_key" ON "FlowContactSegment"("connectionId", "authorizationAt", "name");
ALTER TABLE "FlowContactSegment" ADD CONSTRAINT "FlowContactSegment_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "FlowReplySnippet" (
  "id" TEXT PRIMARY KEY,
  "connectionId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "FlowReplySnippet_connectionId_title_key" ON "FlowReplySnippet"("connectionId", "title");
ALTER TABLE "FlowReplySnippet" ADD CONSTRAINT "FlowReplySnippet_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
