import api, { type ApiErrorResponse, type ApiSuccessResponse } from './api';

export type BallotInfo = {
  electionId: string;
  title: string;
  effectiveStatus: 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'CLOSED';
  eligible: boolean;
  candidates: Array<{
    id: string;
    name: string;
    party: string | null;
    position: string | null;
    bio: string | null;
    photoKey: string | null;
  }>;
  participationState: 'NOT_AUTHORIZED' | 'CREDENTIAL_ISSUED';
  grantValid: boolean;
  grantExpiresAt: string | null;
  signingPublicKey: string | null;
  suite: string | null;
};

export type ReceiptVerification = {
  status: 'PENDING_ANCHOR' | 'ANCHORED' | 'FINALIZED' | 'MISMATCH';
  chain: {
    chainId: number;
    contractAddress: string;
    txHash: string;
    blockNumber: number;
    blockHash: string;
    parentHash: string;
  } | null;
  checks: {
    databaseBallot: boolean;
    batchConfirmed: boolean;
    chainEvent: 'MATCH' | 'MISSING' | 'UNAVAILABLE';
    ciphertextMatches: boolean | null;
    ballotHashMatches: boolean | null;
    electionFinalized: boolean | null;
  };
};

export type ResultPublicationStatus = {
  electionId: string;
  ready: boolean;
  published: boolean;
  conditions: Array<{ key: string; label: string; passed: boolean }>;
  unmetConditions: string[];
  publication: {
    electionId: string;
    publishedAt: string;
    publishedById: string;
    finalizationTxHash: string;
    ballotSetHash: string;
  } | null;
};

export type PublishedElectionResults = {
  electionId: string;
  title: string;
  candidates: Array<{ candidateId: string; name: string; count: number; percentage: number }>;
  totalValidBallots: number;
  turnout: { ballots: number; eligible: number; percentage: number };
  winner: string;
  ballotSetHash: string;
  finalizationTxHash: string;
  publishedAt: string;
};

export type VotingStats = {
  eligible: number;
  credentialsIssued: number;
  ballotsRecorded: number;
  duplicateBallotAttempts: number;
  invalidTokenAttempts: number;
  keyFingerprints: { signing: string; encryption: string } | null;
  tallyStatus: 'TALLIED' | 'NOT_TALLIED';
};

export type ElectionTally = {
  electionId: string;
  results: Record<string, number>;
  invalidCount: number;
  totalBallots: number;
  ballotSetHash: string;
  talliedAt: string;
};

export type BlockchainView =
  | {
      configured: false;
      status: 'NOT_CONFIGURED';
      message: string;
    }
  | {
      configured: true;
      status: 'VERIFIED' | 'MISMATCH';
      checks: {
        databaseElectionClosed: boolean;
        electionClosed: boolean;
        ballotCounts: boolean;
        sequentialIndexes: boolean;
        ciphertextBytes: boolean;
        ballotHashes: boolean;
        nullifiers: boolean;
        linkedHashes: boolean;
        finalChainHead: boolean;
        tallyHash: boolean;
      };
      databaseBallotCount: number;
      onChainExpectedBallotCount: number;
      onChainBallotCount: number;
      chainHead: string;
      tallyHash: string;
      blocks: Array<{
        index: number;
        ballotHash: string;
        previousChainHead: string;
        chainHead: string;
        transactionHash: string;
        blockNumber: number;
        blockHash: string;
        parentHash: string;
        timestamp: number;
      }>;
    };

export const votingApi = {
  ballotInfo: (electionId: string) =>
    api.get<ApiSuccessResponse<BallotInfo>>(`/api/voting/elections/${electionId}/ballot-info`)
      .then((response) => response.data.data),
  authorize: (electionId: string, blindedMessage: string) =>
    api.post<ApiSuccessResponse<{ blindSignature: string }>>('/api/voting/authorize', {
      electionId,
      blindedMessage,
    }).then((response) => response.data.data),
  castAnonymous: async (body: {
    electionId: string;
    token: string;
    signature: string;
    candidateId: string;
  }): Promise<{ success: true; data: { ballotReference: string } } | { success: false; error: { code: string; message: string; details?: unknown } }> => {
    const response = await fetch('/api/voting/cast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify(body),
    });
    return response.json();
  },
  verifyReceipt: async (ballotReference: string): Promise<ReceiptVerification> => {
    const response = await fetch(`/api/receipts/${encodeURIComponent(ballotReference)}/verify`, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
    });
    const payload = await response.json() as ApiSuccessResponse<ReceiptVerification> | ApiErrorResponse;
    if (!response.ok || !payload.success) {
      throw new Error('No matching receipt was found, or verification is unavailable.');
    }
    return payload.data;
  },
  resultStatus: (electionId: string) =>
    api.get<ApiSuccessResponse<ResultPublicationStatus>>(`/api/admin/elections/${electionId}/results/status`)
      .then((response) => response.data.data),
  publishResults: (electionId: string) =>
    api.post<ApiSuccessResponse<ResultPublicationStatus['publication']>>(`/api/admin/elections/${electionId}/results/publish`, {})
      .then((response) => response.data.data),
  voterResults: (electionId: string) =>
    api.get<ApiSuccessResponse<PublishedElectionResults>>(`/api/voter/elections/${electionId}/results`)
      .then((response) => response.data.data),
  adminStats: (electionId: string) =>
    api.get<ApiSuccessResponse<VotingStats>>(`/api/admin/elections/${electionId}/voting-stats`)
      .then((response) => response.data.data),
  tally: (electionId: string) =>
    api.post<ApiSuccessResponse<ElectionTally>>(`/api/admin/elections/${electionId}/tally`, {})
      .then((response) => response.data.data),
  getTally: (electionId: string) =>
    api.get<ApiSuccessResponse<ElectionTally | null>>(`/api/admin/elections/${electionId}/tally`)
      .then((response) => response.data.data),
  blockchain: (electionId: string) =>
    api.get<ApiSuccessResponse<BlockchainView>>(`/api/admin/elections/${electionId}/blockchain`)
      .then((response) => response.data.data),
};
