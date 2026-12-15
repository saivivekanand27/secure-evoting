// Set test environment variables before any imports
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://evoting_user:evoting_secure_pass_2024@localhost:5432/evoting_test_db';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-characters-long-for-testing';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
process.env.COOKIE_DOMAIN = 'localhost';
process.env.PORT = '5001';
process.env.JWT_EXPIRES_IN = '1h';
process.env.RATE_LIMIT_GLOBAL_MAX = '1000';
process.env.RATE_LIMIT_AUTH_MAX = '100';
process.env.FACE_SERVICE_KEY = 'test-face-service-key-that-is-at-least-32-chars';
process.env.FACE_DATA_ENCRYPTION_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
process.env.OTP_HMAC_SECRET = 'test-otp-hmac-secret-at-least-32-characters';
process.env.LOW_RISK_GRANT_TTL_MINUTES = '15';
process.env.RISK_IP_HMAC_SECRET = 'test-risk-ip-hmac-secret-at-least-32-characters';
process.env.ELECTION_KEY_ENCRYPTION_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
process.env.ELECTION_SIGNING_KEY_BITS =
  process.env.CHAIN_RESYNC_INTEGRATION_TEST === '1' ? '3072' : '2048';
process.env.VOTE_CAST_RATE_LIMIT_WINDOW_MS = '60000';
process.env.VOTE_CAST_RATE_LIMIT_MAX = '100';

// Guard: refuse to run tests against a non-test database
const dbUrl = process.env.DATABASE_URL;
let databaseName = '';
try {
  databaseName = decodeURIComponent(new URL(dbUrl ?? '').pathname.replace(/^\/+/, ''));
} catch {
  databaseName = '';
}
if (!databaseName.toLowerCase().includes('_test')) {
  process.stderr.write(
    '\n❌ ABORTING: DATABASE_URL does not contain "_test". ' +
    'Tests must run against a dedicated test database to prevent data loss.\n' +
    `   Current database name: ${databaseName || '(not set or invalid URL)'}\n\n`,
  );
  process.exit(1);
}

import type { PrismaClient } from '@prisma/client';

let prisma: PrismaClient;

beforeAll(async () => {
  ({ prisma } = await import('../config/database.js'));
});

afterEach(async () => {
  await prisma.$transaction([
    prisma.accountBlock.deleteMany(),
    prisma.riskAssessment.deleteMany(),
    prisma.authGrant.deleteMany(),
    prisma.otpChallenge.deleteMany(),
    prisma.securityEvent.deleteMany(),
    prisma.electionTally.deleteMany(),
    prisma.electionResultPublication.deleteMany(),
    prisma.ballot.deleteMany(),
    prisma.electionParticipation.deleteMany(),
    prisma.electionKeys.deleteMany(),
    prisma.faceAttempt.deleteMany(),
    prisma.faceChallenge.deleteMany(),
    prisma.faceProfile.deleteMany(),
    prisma.adminAuditLog.deleteMany(),
    prisma.chainTamperSnapshot.deleteMany(),
    prisma.chainAnchorBatch.deleteMany(),
    prisma.chainAnchorJob.deleteMany(),
    prisma.electionChain.deleteMany(),
    prisma.chainDeployment.deleteMany(),
    prisma.electionVoter.deleteMany(),
    prisma.candidate.deleteMany(),
    prisma.election.deleteMany(),
    prisma.voter.deleteMany(),
    prisma.adminUser.deleteMany(),
  ]);
});

afterAll(async () => {
  await prisma.$disconnect();
});
