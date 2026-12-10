-- CreateEnum
CREATE TYPE "SecurityEventType" AS ENUM ('LOGIN_SUCCESS', 'LOGIN_FAILED', 'ADMIN_LOGIN_FAILED', 'FACE_CHALLENGE_REQUESTED', 'FACE_VERIFICATION_PASSED', 'FACE_VERIFICATION_FAILED', 'DUPLICATE_FACE_ATTEMPT', 'OTP_REQUESTED', 'OTP_FAILED', 'OTP_LOCKED', 'OTP_VERIFIED', 'OTP_DELIVERY_FAILED', 'GRANT_ISSUED', 'RISK_ELEVATED', 'ACCOUNT_BLOCKED', 'ACCOUNT_UNBLOCKED', 'SECURITY_ALERT_SENT', 'VOTE_AUTHORIZED', 'VOTE_DUPLICATE_ATTEMPT', 'DUPLICATE_BALLOT_ATTEMPT', 'INVALID_TOKEN_ATTEMPT');

-- CreateEnum
CREATE TYPE "SecuritySeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "OtpStatus" AS ENUM ('PENDING', 'VERIFIED', 'LOCKED');

-- CreateEnum
CREATE TYPE "RiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "RiskAction" AS ENUM ('ALLOW', 'STEP_UP', 'BLOCK');

-- CreateEnum
CREATE TYPE "RiskContext" AS ENUM ('FACE_CHALLENGE', 'FACE_VERIFY', 'OTP_SEND', 'OTP_VERIFY', 'GRANT', 'ON_DEMAND');

-- CreateEnum
CREATE TYPE "VoterStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "ElectionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED');

-- CreateEnum
CREATE TYPE "FaceAttemptKind" AS ENUM ('ENROLLMENT', 'VERIFICATION');

-- CreateEnum
CREATE TYPE "FaceAttemptOutcome" AS ENUM ('PASSED', 'NO_FACE', 'MULTIPLE_FACES', 'LOW_QUALITY', 'LIVENESS_FAILED', 'NOT_MATCHED', 'DUPLICATE_FACE', 'SERVICE_ERROR');

-- CreateEnum
CREATE TYPE "FaceChallengeType" AS ENUM ('NONE', 'BLINK', 'TURN_LEFT', 'TURN_RIGHT');

-- CreateTable
CREATE TABLE "Voter" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" "VoterStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Voter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Election" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "ElectionStatus" NOT NULL DEFAULT 'DRAFT',
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Election_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Candidate" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "party" TEXT,
    "position" TEXT,
    "bio" TEXT,
    "photoKey" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElectionVoter" (
    "electionId" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "addedById" TEXT NOT NULL,

    CONSTRAINT "ElectionVoter_pkey" PRIMARY KEY ("electionId","voterId")
);

-- CreateTable
CREATE TABLE "FaceProfile" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "encryptedTemplates" BYTEA NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "modelName" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "embeddingDim" INTEGER NOT NULL,
    "templateCount" INTEGER NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "consentVersion" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FaceProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaceChallenge" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "purpose" "FaceAttemptKind" NOT NULL,
    "type" "FaceChallengeType" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FaceChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaceAttempt" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "kind" "FaceAttemptKind" NOT NULL,
    "outcome" "FaceAttemptOutcome" NOT NULL,
    "similarity" DOUBLE PRECISION,
    "matchedVoterId" TEXT,
    "challengeType" "FaceChallengeType",
    "detail" TEXT,
    "expiresAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FaceAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" TEXT NOT NULL,
    "voterId" TEXT,
    "type" "SecurityEventType" NOT NULL,
    "severity" "SecuritySeverity" NOT NULL,
    "ipHash" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "faceAttemptId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "status" "OtpStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL,
    "resendCount" INTEGER NOT NULL DEFAULT 0,
    "lastSentAt" TIMESTAMP(3) NOT NULL,
    "riskLevelAtIssue" "RiskLevel" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),

    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthGrant" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "otpChallengeId" TEXT NOT NULL,
    "faceAttemptId" TEXT NOT NULL,
    "riskScore" INTEGER NOT NULL,
    "riskLevel" "RiskLevel" NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "AuthGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElectionKeys" (
    "electionId" TEXT NOT NULL,
    "signingPublicKey" TEXT NOT NULL,
    "signingPrivateKeyEnc" BYTEA NOT NULL,
    "signingPrivateIv" BYTEA NOT NULL,
    "signingPrivateTag" BYTEA NOT NULL,
    "encryptionPublicKey" TEXT NOT NULL,
    "encryptionPrivateKeyEnc" BYTEA NOT NULL,
    "encryptionPrivateIv" BYTEA NOT NULL,
    "encryptionPrivateTag" BYTEA NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "signingKeyFingerprint" TEXT NOT NULL,
    "encryptionKeyFingerprint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElectionKeys_pkey" PRIMARY KEY ("electionId")
);

-- CreateTable
CREATE TABLE "ElectionParticipation" (
    "electionId" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "blindedMessageHash" TEXT NOT NULL,
    "authorizedHour" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ElectionParticipation_pkey" PRIMARY KEY ("electionId","voterId")
);

-- CreateTable
CREATE TABLE "Ballot" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "nullifier" TEXT NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "ciphertextHash" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "castHour" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ballot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElectionTally" (
    "electionId" TEXT NOT NULL,
    "results" JSONB NOT NULL,
    "invalidCount" INTEGER NOT NULL,
    "totalBallots" INTEGER NOT NULL,
    "ballotSetHash" TEXT NOT NULL,
    "talliedAt" TIMESTAMP(3) NOT NULL,
    "talliedById" TEXT NOT NULL,

    CONSTRAINT "ElectionTally_pkey" PRIMARY KEY ("electionId")
);

-- CreateTable
CREATE TABLE "RiskAssessment" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "context" "RiskContext" NOT NULL,
    "score" INTEGER NOT NULL,
    "level" "RiskLevel" NOT NULL,
    "action" "RiskAction" NOT NULL,
    "signals" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiskAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountBlock" (
    "id" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "riskAssessmentId" TEXT NOT NULL,
    "blockedAt" TIMESTAMP(3) NOT NULL,
    "blockedUntil" TIMESTAMP(3) NOT NULL,
    "liftedAt" TIMESTAMP(3),
    "liftedById" TEXT,
    "liftNote" TEXT,

    CONSTRAINT "AccountBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "electionId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Voter_voterId_key" ON "Voter"("voterId");

-- CreateIndex
CREATE UNIQUE INDEX "Voter_email_key" ON "Voter"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_electionId_nameKey_key" ON "Candidate"("electionId", "nameKey");

-- CreateIndex
CREATE INDEX "ElectionVoter_voterId_idx" ON "ElectionVoter"("voterId");

-- CreateIndex
CREATE UNIQUE INDEX "FaceProfile_voterId_key" ON "FaceProfile"("voterId");

-- CreateIndex
CREATE INDEX "FaceChallenge_voterId_createdAt_idx" ON "FaceChallenge"("voterId", "createdAt");

-- CreateIndex
CREATE INDEX "FaceAttempt_voterId_createdAt_idx" ON "FaceAttempt"("voterId", "createdAt");

-- CreateIndex
CREATE INDEX "FaceAttempt_outcome_createdAt_idx" ON "FaceAttempt"("outcome", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_voterId_type_createdAt_idx" ON "SecurityEvent"("voterId", "type", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ipHash_type_createdAt_idx" ON "SecurityEvent"("ipHash", "type", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_createdAt_idx" ON "SecurityEvent"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OtpChallenge_faceAttemptId_key" ON "OtpChallenge"("faceAttemptId");

-- CreateIndex
CREATE INDEX "OtpChallenge_voterId_status_expiresAt_idx" ON "OtpChallenge"("voterId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuthGrant_otpChallengeId_key" ON "AuthGrant"("otpChallengeId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthGrant_faceAttemptId_key" ON "AuthGrant"("faceAttemptId");

-- CreateIndex
CREATE INDEX "AuthGrant_voterId_expiresAt_idx" ON "AuthGrant"("voterId", "expiresAt");

-- CreateIndex
CREATE INDEX "ElectionParticipation_electionId_authorizedHour_idx" ON "ElectionParticipation"("electionId", "authorizedHour");

-- CreateIndex
CREATE INDEX "Ballot_electionId_castHour_idx" ON "Ballot"("electionId", "castHour");

-- CreateIndex
CREATE UNIQUE INDEX "Ballot_electionId_nullifier_key" ON "Ballot"("electionId", "nullifier");

-- CreateIndex
CREATE UNIQUE INDEX "Ballot_ciphertextHash_key" ON "Ballot"("ciphertextHash");

-- CreateIndex
CREATE INDEX "RiskAssessment_voterId_context_createdAt_idx" ON "RiskAssessment"("voterId", "context", "createdAt");

-- CreateIndex
CREATE INDEX "RiskAssessment_level_createdAt_idx" ON "RiskAssessment"("level", "createdAt");

-- CreateIndex
CREATE INDEX "AccountBlock_voterId_blockedUntil_liftedAt_idx" ON "AccountBlock"("voterId", "blockedUntil", "liftedAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_entityType_entityId_idx" ON "AdminAuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_electionId_createdAt_idx" ON "AdminAuditLog"("electionId", "createdAt");

-- AddForeignKey
ALTER TABLE "Election" ADD CONSTRAINT "Election_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Candidate" ADD CONSTRAINT "Candidate_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionVoter" ADD CONSTRAINT "ElectionVoter_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionVoter" ADD CONSTRAINT "ElectionVoter_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionVoter" ADD CONSTRAINT "ElectionVoter_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceProfile" ADD CONSTRAINT "FaceProfile_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceChallenge" ADD CONSTRAINT "FaceChallenge_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceAttempt" ADD CONSTRAINT "FaceAttempt_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceAttempt" ADD CONSTRAINT "FaceAttempt_matchedVoterId_fkey" FOREIGN KEY ("matchedVoterId") REFERENCES "Voter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityEvent" ADD CONSTRAINT "SecurityEvent_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtpChallenge" ADD CONSTRAINT "OtpChallenge_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtpChallenge" ADD CONSTRAINT "OtpChallenge_faceAttemptId_fkey" FOREIGN KEY ("faceAttemptId") REFERENCES "FaceAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthGrant" ADD CONSTRAINT "AuthGrant_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthGrant" ADD CONSTRAINT "AuthGrant_otpChallengeId_fkey" FOREIGN KEY ("otpChallengeId") REFERENCES "OtpChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthGrant" ADD CONSTRAINT "AuthGrant_faceAttemptId_fkey" FOREIGN KEY ("faceAttemptId") REFERENCES "FaceAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionKeys" ADD CONSTRAINT "ElectionKeys_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionParticipation" ADD CONSTRAINT "ElectionParticipation_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionParticipation" ADD CONSTRAINT "ElectionParticipation_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ballot" ADD CONSTRAINT "Ballot_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionTally" ADD CONSTRAINT "ElectionTally_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectionTally" ADD CONSTRAINT "ElectionTally_talliedById_fkey" FOREIGN KEY ("talliedById") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskAssessment" ADD CONSTRAINT "RiskAssessment_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountBlock" ADD CONSTRAINT "AccountBlock_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "Voter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountBlock" ADD CONSTRAINT "AccountBlock_riskAssessmentId_fkey" FOREIGN KEY ("riskAssessmentId") REFERENCES "RiskAssessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

