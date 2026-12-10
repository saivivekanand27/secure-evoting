CREATE TABLE "ChainAnchorJob" (
  "id" TEXT NOT NULL,
  "electionId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "lastError" TEXT,
  "lockedAt" TIMESTAMP(3),
  "lockedBy" TEXT,
  "orderSeed" TEXT,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChainAnchorJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChainAnchorBatch" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "electionId" TEXT NOT NULL,
  "startIndex" INTEGER NOT NULL,
  "ballotCount" INTEGER NOT NULL,
  "orderSeed" TEXT NOT NULL,
  "transactionHash" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "minedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChainAnchorBatch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChainAnchorJob_electionId_key" ON "ChainAnchorJob"("electionId");
CREATE INDEX "ChainAnchorJob_status_nextAttemptAt_idx" ON "ChainAnchorJob"("status", "nextAttemptAt");
CREATE UNIQUE INDEX "ChainAnchorBatch_electionId_startIndex_key" ON "ChainAnchorBatch"("electionId", "startIndex");
CREATE INDEX "ChainAnchorBatch_electionId_status_idx" ON "ChainAnchorBatch"("electionId", "status");

ALTER TABLE "ChainAnchorBatch"
  ADD CONSTRAINT "ChainAnchorBatch_jobId_fkey"
  FOREIGN KEY ("jobId") REFERENCES "ChainAnchorJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
