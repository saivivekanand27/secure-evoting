ALTER TYPE "ChainDeploymentStatus" ADD VALUE 'PENDING';

DROP INDEX IF EXISTS "ChainDeployment_contractAddress_key";

CREATE UNIQUE INDEX "ChainDeployment_chainId_contractAddress_deploymentBlockHash_key"
  ON "ChainDeployment"("chainId", "contractAddress", "deploymentBlockHash");

CREATE UNIQUE INDEX "ChainAnchorBatch_deploymentId_electionId_startIndex_key"
  ON "ChainAnchorBatch"("deploymentId", "electionId", "startIndex");
