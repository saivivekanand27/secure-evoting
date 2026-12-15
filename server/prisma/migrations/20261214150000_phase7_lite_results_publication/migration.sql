CREATE TABLE "ElectionResultPublication" (
  "electionId" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedById" TEXT NOT NULL,
  "finalizationTxHash" TEXT NOT NULL,
  "ballotSetHash" TEXT NOT NULL,
  CONSTRAINT "ElectionResultPublication_pkey" PRIMARY KEY ("electionId")
);

ALTER TABLE "ElectionResultPublication"
  ADD CONSTRAINT "ElectionResultPublication_electionId_fkey"
  FOREIGN KEY ("electionId") REFERENCES "Election"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ElectionResultPublication"
  ADD CONSTRAINT "ElectionResultPublication_publishedById_fkey"
  FOREIGN KEY ("publishedById") REFERENCES "AdminUser"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

