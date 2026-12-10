import 'dotenv/config';
import { env } from '../src/config/env.js';
import { createBlockchainLedger } from '../src/blockchain/ledgerClient.js';
import { prisma } from '../src/config/database.js';

const ledger = createBlockchainLedger(
  env.BLOCKCHAIN_ENABLED === 'true',
  env.BLOCKCHAIN_CONTRACT_ADDRESS && (env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY)
    ? {
        rpcUrl: env.CHAIN_RPC_URL ?? env.BLOCKCHAIN_RPC_URL,
        chainId: env.CHAIN_ID ?? env.BLOCKCHAIN_CHAIN_ID,
        contractAddress: env.CHAIN_CONTRACT_ADDRESS ?? env.BLOCKCHAIN_CONTRACT_ADDRESS,
        operatorPrivateKey: env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY!,
        maxBatchSize: env.ANCHOR_MAX_BATCH_SIZE,
      }
    : null,
);

if (!ledger) throw new Error('Blockchain anchoring is not enabled');

const elections = await prisma.election.findMany({ select: { id: true } });
for (const election of elections) {
  await ledger.reRegisterElection(election.id);
  await prisma.chainAnchorJob.upsert({
    where: { electionId: election.id },
    create: { electionId: election.id, status: 'PENDING' },
    update: { status: 'PENDING', lockedAt: null, lockedBy: null, lastError: null, nextAttemptAt: new Date() },
  });
}
process.stdout.write(`Chain resync queued ${elections.length} election(s)\n`);
await prisma.$disconnect();
