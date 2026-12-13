CREATE TYPE "ChainDeploymentStatus" AS ENUM ('ACTIVE', 'INVALID');

ALTER TABLE "ChainAnchorJob"
  ADD COLUMN "claimedAt" TIMESTAMP(3);

ALTER TABLE "ChainAnchorBatch"
  ADD COLUMN "ballotHashes" JSONB,
  ADD COLUMN "nullifiers" JSONB,
  ADD COLUMN "deploymentId" TEXT;

DROP INDEX IF EXISTS "ChainAnchorBatch_electionId_startIndex_key";

CREATE TABLE "ChainDeployment" (
  "id" TEXT NOT NULL,
  "chainId" INTEGER NOT NULL,
  "contractAddress" TEXT NOT NULL,
  "deploymentTxHash" TEXT NOT NULL,
  "deploymentBlockNumber" INTEGER NOT NULL,
  "deploymentBlockHash" TEXT NOT NULL,
  "status" "ChainDeploymentStatus" NOT NULL DEFAULT 'ACTIVE',
  "deployedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "invalidatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChainDeployment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChainDeployment_contractAddress_key"
  ON "ChainDeployment"("contractAddress");
CREATE INDEX "ChainDeployment_chainId_status_idx"
  ON "ChainDeployment"("chainId", "status");
CREATE UNIQUE INDEX "ChainDeployment_one_active_key"
  ON "ChainDeployment"("status")
  WHERE "status" = 'ACTIVE';

CREATE TABLE "ElectionChain" (
  "id" TEXT NOT NULL,
  "electionId" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ElectionChain_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ElectionChain_electionId_deploymentId_key"
  ON "ElectionChain"("electionId", "deploymentId");
CREATE INDEX "ElectionChain_deploymentId_idx"
  ON "ElectionChain"("deploymentId");

CREATE TABLE "ChainTamperSnapshot" (
  "id" TEXT NOT NULL,
  "electionId" TEXT NOT NULL,
  "ballotId" TEXT NOT NULL,
  "originalCiphertext" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChainTamperSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChainTamperSnapshot_electionId_key"
  ON "ChainTamperSnapshot"("electionId");
CREATE UNIQUE INDEX "ChainTamperSnapshot_ballotId_key"
  ON "ChainTamperSnapshot"("ballotId");
CREATE INDEX "ChainAnchorBatch_deploymentId_electionId_startIndex_idx"
  ON "ChainAnchorBatch"("deploymentId", "electionId", "startIndex");

ALTER TABLE "ChainAnchorBatch"
  ADD CONSTRAINT "ChainAnchorBatch_deploymentId_fkey"
  FOREIGN KEY ("deploymentId") REFERENCES "ChainDeployment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ElectionChain"
  ADD CONSTRAINT "ElectionChain_electionId_fkey"
  FOREIGN KEY ("electionId") REFERENCES "Election"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ElectionChain_deploymentId_fkey"
  FOREIGN KEY ("deploymentId") REFERENCES "ChainDeployment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ChainTamperSnapshot"
  ADD CONSTRAINT "ChainTamperSnapshot_ballotId_fkey"
  FOREIGN KEY ("ballotId") REFERENCES "Ballot"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
