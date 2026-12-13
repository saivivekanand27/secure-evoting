import 'dotenv/config';
import { createHash } from 'node:crypto';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';

if (env.NODE_ENV === 'production') {
  throw new Error('Chain tamper tool is forbidden in production');
}

const args = process.argv.slice(2);
const electionIndex = args.findIndex((argument) => argument === '--election');
const electionId = electionIndex >= 0 ? args[electionIndex + 1] : undefined;
const restore = args.includes('--restore');
if (!electionId) throw new Error('Usage: npm run chain:tamper -- --election <id> [--restore]');

const election = await prisma.election.findUnique({ where: { id: electionId } });
if (!election) throw new Error(`Election not found: ${electionId}`);

if (restore) {
  const snapshot = await prisma.chainTamperSnapshot.findUnique({
    where: { electionId },
  });
  if (!snapshot) throw new Error(`No tamper snapshot found for election ${electionId}`);
  const originalHash = createHash('sha256').update(snapshot.originalCiphertext).digest('hex');
  await prisma.ballot.update({
    where: { id: snapshot.ballotId },
    data: {
      ciphertext: snapshot.originalCiphertext,
      ciphertextHash: originalHash,
    },
  });
  await prisma.chainTamperSnapshot.delete({ where: { electionId } });
  process.stdout.write(
    `RESTORED ballot reference=${snapshot.originalCiphertext.length > 0 ? originalHash : 'unknown'} election=${electionId}\n`,
  );
} else {
  const existing = await prisma.chainTamperSnapshot.findUnique({ where: { electionId } });
  if (existing) throw new Error(`Election ${electionId} is already tampered; use --restore first`);
  const ballot = await prisma.ballot.findFirst({
    where: { electionId },
    orderBy: [{ ciphertextHash: 'asc' }, { id: 'asc' }],
  });
  if (!ballot) throw new Error(`Election ${electionId} has no ballot to tamper`);

  await prisma.chainTamperSnapshot.create({
    data: {
      electionId,
      ballotId: ballot.id,
      originalCiphertext: ballot.ciphertext,
    },
  });
  const tampered = Buffer.from(ballot.ciphertext);
  tampered[0] = (tampered[0] ?? 0) ^ 0xff;
  const tamperedHash = createHash('sha256').update(tampered).digest('hex');
  await prisma.ballot.update({
    where: { id: ballot.id },
    data: { ciphertext: tampered, ciphertextHash: tamperedHash },
  });
  process.stdout.write(
    `TAMPERED ballot reference=${ballot.ciphertextHash} newReference=${tamperedHash} election=${electionId}\n`,
  );
}

await prisma.$disconnect();
