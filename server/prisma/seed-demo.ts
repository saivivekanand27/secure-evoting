import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { prisma } from '../src/config/database.js';
import { systemClock } from '../src/lib/clock.js';
import { createElection, transitionElection } from '../src/services/election.service.js';
import { createCandidate } from '../src/services/candidate.service.js';
import { addEligibleVoters } from '../src/services/eligibility.service.js';

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seed refuses to run in production');
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail) throw new Error('ADMIN_EMAIL is required to select the existing seeded admin');
  const admin = await prisma.adminUser.findUnique({ where: { email: adminEmail } });
  if (!admin) throw new Error(`No existing admin found for ${adminEmail}. Run npm run db:seed first.`);

  const password = process.env.DEMO_PASSWORD?.trim() || randomBytes(12).toString('base64url');
  if (password.length < 8) throw new Error('DEMO_PASSWORD must be at least 8 characters');
  const passwordHash = await bcrypt.hash(password, 12);

  const demoVoters = [
    { fullName: 'Demo Voter Alpha', voterId: 'DEMO-VOTER-001', email: 'demo.alpha@evoting.local', status: 'ACTIVE' as const },
    { fullName: 'Demo Voter Beta', voterId: 'DEMO-VOTER-002', email: 'demo.beta@evoting.local', status: 'ACTIVE' as const },
    { fullName: 'Demo Voter Suspended', voterId: 'DEMO-VOTER-003', email: 'demo.suspended@evoting.local', status: 'SUSPENDED' as const },
  ];

  const voters = [];
  for (const voter of demoVoters) {
    voters.push(await prisma.voter.upsert({
      where: { email: voter.email },
      update: { fullName: voter.fullName, voterId: voter.voterId, status: voter.status },
      create: { ...voter, passwordHash },
    }));
  }

  const now = systemClock.now();
  const draftStart = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const draftEnd = new Date(draftStart.getTime() + 24 * 60 * 60 * 1000);
  let draft = await prisma.election.findFirst({ where: { title: 'Demo Election - DRAFT' } });
  if (!draft) draft = await createElection(admin.id, {
    title: 'Demo Election - DRAFT',
    description: 'Clearly labeled demo DRAFT election for Phase 2 testing.',
    startTime: draftStart.toISOString(),
    endTime: draftEnd.toISOString(),
  }, systemClock);
  for (const candidate of [
    { name: 'Demo Candidate Alpha', party: 'Civic Demo', position: 'Representative', displayOrder: 0 },
    { name: 'Demo Candidate Beta', party: 'Progress Demo', position: 'Representative', displayOrder: 1 },
  ]) {
    const existing = await prisma.candidate.findFirst({ where: { electionId: draft.id, nameKey: candidate.name.toLowerCase() } });
    if (!existing) await createCandidate(draft.id, admin.id, candidate);
  }

  const scheduledStart = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const scheduledEnd = new Date(scheduledStart.getTime() + 48 * 60 * 60 * 1000);
  let scheduled = await prisma.election.findFirst({ where: { title: 'Demo Election - SCHEDULED' } });
  if (!scheduled) scheduled = await createElection(admin.id, {
    title: 'Demo Election - SCHEDULED',
    description: 'Clearly labeled demo SCHEDULED election for Phase 2 testing.',
    startTime: scheduledStart.toISOString(),
    endTime: scheduledEnd.toISOString(),
  }, systemClock);
  for (const candidate of [
    { name: 'Scheduled Candidate One', party: 'Civic Demo', position: 'Representative', displayOrder: 0 },
    { name: 'Scheduled Candidate Two', party: 'Progress Demo', position: 'Representative', displayOrder: 1 },
  ]) {
    const existing = await prisma.candidate.findFirst({ where: { electionId: scheduled.id, nameKey: candidate.name.toLowerCase() } });
    if (!existing) await createCandidate(scheduled.id, admin.id, candidate);
  }
  await addEligibleVoters(scheduled.id, admin.id, voters.filter((voter) => voter.status === 'ACTIVE').map((voter) => voter.id), systemClock);
  if (scheduled.status === 'DRAFT') await transitionElection(scheduled.id, admin.id, 'publish', systemClock);

  process.stdout.write('\nDemo seed complete.\n');
  process.stdout.write('Demo voter password: ' + password + '\n');
  process.stdout.write('Demo voter accounts: demo.alpha@evoting.local, demo.beta@evoting.local, demo.suspended@evoting.local\n');
}

main()
  .catch((error) => { process.stderr.write(`\nDemo seed failed: ${error instanceof Error ? error.message : String(error)}\n`); process.exit(1); })
  .finally(async () => prisma.$disconnect());
