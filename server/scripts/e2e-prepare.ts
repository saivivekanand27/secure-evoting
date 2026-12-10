import { prisma } from '../src/config/database.js';
import { systemClock } from '../src/lib/clock.js';
import { createCandidate } from '../src/services/candidate.service.js';
import { createElection, getElection, transitionElection } from '../src/services/election.service.js';
import { addEligibleVoters } from '../src/services/eligibility.service.js';

const titles = ['E2E-A', 'E2E-B', 'E2E-C', 'E2E-D'] as const;

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('E2E preparation refuses to run in production');
  }

  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: npm run e2e:prepare -- <registered-voter-email>');

  const voter = await prisma.voter.findUnique({
    where: { email },
    select: { id: true, email: true, status: true },
  });
  if (!voter || voter.status !== 'ACTIVE') {
    throw new Error(`No active registered voter found for ${email}`);
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const admin = adminEmail
    ? await prisma.adminUser.findUnique({ where: { email: adminEmail } })
    : await prisma.adminUser.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!admin) throw new Error('No admin account is available to create audited E2E elections');

  const existing = await prisma.election.findMany({
    where: { title: { in: [...titles] } },
    select: { title: true },
  });
  if (existing.length > 0) {
    throw new Error(`E2E election title(s) already exist: ${existing.map(({ title }) => title).join(', ')}. Remove the prior test elections before retrying.`);
  }

  const createdElectionIds: string[] = [];
  const now = Date.now();
  const startTime = new Date(now + 60 * 60_000).toISOString();
  const endTime = new Date(now + 4 * 60 * 60_000).toISOString();

  try {
    for (const title of titles) {
      const election = await createElection(admin.id, {
        title,
        description: 'Manual end-to-end test election.',
        startTime,
        endTime,
      }, systemClock);
      createdElectionIds.push(election.id);

      await createCandidate(election.id, admin.id, { name: `${title} Candidate 1`, displayOrder: 1 });
      await createCandidate(election.id, admin.id, { name: `${title} Candidate 2`, displayOrder: 2 });
      await addEligibleVoters(election.id, admin.id, [voter.id], systemClock);
      await transitionElection(election.id, admin.id, 'publish', systemClock);
      await transitionElection(election.id, admin.id, 'open-now', systemClock);
      if ((await getElection(election.id, systemClock)).effectiveStatus !== 'ACTIVE') {
        throw new Error(`${title} did not reach ACTIVE status`);
      }
    }
  } catch (error) {
    try {
      await prisma.$transaction([
        prisma.adminAuditLog.deleteMany({ where: { electionId: { in: createdElectionIds } } }),
        prisma.election.deleteMany({ where: { id: { in: createdElectionIds } } }),
      ]);
    } catch (cleanupError) {
      const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : 'unknown cleanup error';
      throw new Error(`E2E preparation failed and cleanup could not remove only its new records: ${cleanupMessage}`);
    }
    throw error;
  }

  for (const title of titles) process.stdout.write(`${title}\n`);
  process.stdout.write(`Prepared ${titles.length} active elections for ${voter.email}; each has two candidates and a real service-layer audit trail.\n`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown E2E preparation error';
    process.stderr.write(`E2E preparation failed: ${message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
