CREATE TABLE "FlowAiSettings" (
    "connectionId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FlowAiSettings_pkey" PRIMARY KEY ("connectionId")
);

CREATE TABLE "FlowKnowledgeEntry" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FlowKnowledgeEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FlowCatalogProduct" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" TEXT,
    "availability" TEXT,
    "url" TEXT NOT NULL,
    "mediaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FlowCatalogProduct_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FlowKnowledgeEntry_connectionId_idx" ON "FlowKnowledgeEntry"("connectionId");
CREATE UNIQUE INDEX "FlowCatalogProduct_connectionId_mediaId_key" ON "FlowCatalogProduct"("connectionId", "mediaId");
CREATE INDEX "FlowCatalogProduct_connectionId_idx" ON "FlowCatalogProduct"("connectionId");
ALTER TABLE "FlowAiSettings" ADD CONSTRAINT "FlowAiSettings_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowKnowledgeEntry" ADD CONSTRAINT "FlowKnowledgeEntry_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowCatalogProduct" ADD CONSTRAINT "FlowCatalogProduct_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
