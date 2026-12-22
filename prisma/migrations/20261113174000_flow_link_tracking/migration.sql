CREATE TABLE "FlowTrackedLink" (
  "id" TEXT NOT NULL,
  "automationId" TEXT NOT NULL,
  "authorizationAt" TIMESTAMP(3) NOT NULL,
  "destination" TEXT NOT NULL,
  "destinationHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FlowTrackedLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FlowTrackedLink_automationId_authorizationAt_destinationHas_key" ON "FlowTrackedLink"("automationId", "authorizationAt", "destinationHash");
ALTER TABLE "FlowTrackedLink" ADD CONSTRAINT "FlowTrackedLink_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "FlowAutomation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "FlowLinkClickDay" (
  "linkId" TEXT NOT NULL,
  "day" TIMESTAMP(3) NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "FlowLinkClickDay_pkey" PRIMARY KEY ("linkId", "day")
);
CREATE INDEX "FlowLinkClickDay_day_idx" ON "FlowLinkClickDay"("day");
ALTER TABLE "FlowLinkClickDay" ADD CONSTRAINT "FlowLinkClickDay_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "FlowTrackedLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
