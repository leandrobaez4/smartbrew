CREATE TABLE "FlowFolder" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FlowFolder_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "FlowAutomation" ADD COLUMN "archivedAt" TIMESTAMP(3), ADD COLUMN "folderId" TEXT;

CREATE UNIQUE INDEX "FlowFolder_connectionId_name_key" ON "FlowFolder"("connectionId", "name");
CREATE INDEX "FlowAutomation_connectionId_archivedAt_folderId_idx" ON "FlowAutomation"("connectionId", "archivedAt", "folderId");

ALTER TABLE "FlowFolder" ADD CONSTRAINT "FlowFolder_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowAutomation" ADD CONSTRAINT "FlowAutomation_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "FlowFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
