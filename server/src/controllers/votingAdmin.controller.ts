import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { routeParam } from '../utils/params.js';
import type { IClock } from '../lib/clock.js';
import { prisma } from '../config/database.js';
import { getOrTallyElection, getElectionTally } from '../services/votingTally.service.js';
import { getElectionBlockchainView } from '../services/blockchainAnchor.service.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import { NotFoundError } from '../utils/errors.js';

export const stats = asyncHandler(async (req: Request, res: Response) => {
  const electionId = routeParam(req, 'id');
  const election = await prisma.election.findUnique({ where: { id: electionId }, include: { keys: true } });
  if (!election) throw new NotFoundError('Election not found');
  const [eligible, credentialsIssued, ballotsRecorded, duplicateEvents, invalidEvents, tally] = await Promise.all([
    prisma.electionVoter.count({ where: { electionId } }),
    prisma.electionParticipation.count({ where: { electionId } }),
    prisma.ballot.count({ where: { electionId } }),
    prisma.securityEvent.findMany({ where: { type: 'DUPLICATE_BALLOT_ATTEMPT', voterId: null, ipHash: null }, select: { metadata: true } }),
    prisma.securityEvent.findMany({ where: { type: 'INVALID_TOKEN_ATTEMPT', voterId: null, ipHash: null }, select: { metadata: true } }),
    prisma.electionTally.findUnique({ where: { electionId } }),
  ]);
  const countForElection = (items: Array<{ metadata: unknown }>) => items.filter((item) => {
    if (typeof item.metadata !== 'object' || item.metadata === null) return false;
    return (item.metadata as { electionId?: string }).electionId === electionId;
  }).length;
  sendSuccess(res, {
    eligible,
    credentialsIssued,
    ballotsRecorded,
    duplicateBallotAttempts: countForElection(duplicateEvents),
    invalidTokenAttempts: countForElection(invalidEvents),
    keyFingerprints: election.keys ? {
      signing: election.keys.signingKeyFingerprint,
      encryption: election.keys.encryptionKeyFingerprint,
    } : null,
    tallyStatus: tally ? 'TALLIED' : 'NOT_TALLIED',
  });
});

export const tally = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const ledger = req.app.locals.blockchainLedger as IBlockchainLedger | null;
  sendSuccess(
    res,
    await getOrTallyElection(
      routeParam(req, 'id'),
      req.user.id,
      req.app.locals.clock as IClock,
      ledger ?? undefined,
      req.app.locals.anchorMaxBatchSize as number,
    ),
  );
});

export const getTally = asyncHandler(async (req: Request, res: Response) => {
  sendSuccess(res, await getElectionTally(routeParam(req, 'id')));
});

export const blockchain = asyncHandler(async (req: Request, res: Response) => {
  const ledger = req.app.locals.blockchainLedger as IBlockchainLedger | null;
  if (!ledger) {
    sendSuccess(res, {
      configured: false,
      status: 'NOT_CONFIGURED',
      message: 'Configure and deploy EVoteLedger to view on-chain ballot integrity.',
    });
    return;
  }
  sendSuccess(res, await getElectionBlockchainView(routeParam(req, 'id'), ledger));
});
