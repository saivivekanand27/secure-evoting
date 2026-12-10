import { prisma } from '../src/config/database.js';
import { generateElectionKeyMaterial } from '../src/lib/votingKeys.js';

async function main() {
  const elections = await prisma.election.findMany({
    where: { status: 'PUBLISHED', keys: null },
    select: { id: true },
  });
  let generated = 0;
  for (const election of elections) {
    const exists = await prisma.electionKeys.findUnique({ where: { electionId: election.id } });
    if (exists) continue;
    const material = await generateElectionKeyMaterial(election.id);
    await prisma.electionKeys.create({
      data: {
        electionId: election.id,
        signingPublicKey: material.signingPublicKey,
        signingPrivateKeyEnc: material.signingPrivateKeyEnc,
        signingPrivateIv: material.signingPrivateIv,
        signingPrivateTag: material.signingPrivateTag,
        encryptionPublicKey: material.encryptionPublicKey,
        encryptionPrivateKeyEnc: material.encryptionPrivateKeyEnc,
        encryptionPrivateIv: material.encryptionPrivateIv,
        encryptionPrivateTag: material.encryptionPrivateTag,
        keyVersion: material.keyVersion,
        signingKeyFingerprint: material.signingKeyFingerprint,
        encryptionKeyFingerprint: material.encryptionKeyFingerprint,
      },
    });
    generated += 1;
  }
  process.stdout.write(`Backfilled ${generated} election key pairs\n`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown error';
    process.stderr.write(`Backfill failed: ${message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
