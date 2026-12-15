import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VerifyReceipt from '@/pages/VerifyReceipt';
import Vote from '@/pages/voter/Vote';
import Results from '@/pages/voter/Results';
import Receipts from '@/pages/voter/Receipts';
import { listDeviceReceipts, receiptStorageKey, saveDeviceReceipt } from '@/lib/receipts';
import { storeVotingCredential } from '@/lib/votingCrypto';
import { votingApi, type BallotInfo, type ReceiptVerification } from '@/services/voting';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'receipt-user' } }),
}));

const reference = 'a'.repeat(64);
const ballotInfo: BallotInfo = {
  electionId: 'election-7',
  title: 'Phase Seven Election',
  effectiveStatus: 'ACTIVE',
  eligible: true,
  candidates: [{ id: 'candidate-7', name: 'Candidate Seven', party: null, position: null, bio: null, photoKey: null }],
  participationState: 'CREDENTIAL_ISSUED',
  grantValid: false,
  grantExpiresAt: null,
  signingPublicKey: null,
  suite: null,
};

function verification(status: ReceiptVerification['status']): ReceiptVerification {
  const anchored = status === 'ANCHORED' || status === 'FINALIZED';
  return {
    status,
    chain: anchored ? {
      chainId: 31337,
      contractAddress: `0x${'a'.repeat(40)}`,
      txHash: `0x${'b'.repeat(64)}`,
      blockNumber: 10,
      blockHash: `0x${'c'.repeat(64)}`,
      parentHash: `0x${'d'.repeat(64)}`,
    } : null,
    checks: {
      databaseBallot: true,
      batchConfirmed: anchored,
      chainEvent: status === 'MISMATCH' ? 'MATCH' : anchored ? 'MATCH' : 'MISSING',
      ciphertextMatches: status === 'MISMATCH' ? false : anchored,
      ballotHashMatches: status === 'MISMATCH' ? false : anchored,
      electionFinalized: status === 'FINALIZED',
    },
  };
}

function renderWithRoute(element: React.ReactNode, initialPath: string, routePath: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={queryClient}>
        <Routes><Route path={routePath} element={element} /></Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('Phase 7 device receipts and publication UI', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('scopes receipts by user and discards corrupt local storage safely', () => {
    const receipt = {
      electionId: 'election-7',
      electionTitle: 'Phase Seven Election',
      ballotReference: reference,
      deviceSubmittedAt: new Date().toISOString(),
      status: 'PENDING_ANCHOR' as const,
    };
    saveDeviceReceipt('receipt-user', receipt);
    saveDeviceReceipt('another-user', { ...receipt, electionId: 'other-election' });
    expect(listDeviceReceipts('receipt-user')).toEqual([receipt]);
    localStorage.setItem(receiptStorageKey('receipt-user', 'corrupt-election'), '{invalid');
    expect(listDeviceReceipts('receipt-user')).toEqual([receipt]);
    expect(localStorage.getItem(receiptStorageKey('receipt-user', 'corrupt-election'))).toBeNull();
    expect(listDeviceReceipts('another-user')).toHaveLength(1);
  });

  it('lists only the logged-in user’s receipts on this device', () => {
    saveDeviceReceipt('receipt-user', {
      electionId: 'election-7',
      electionTitle: 'Phase Seven Election',
      ballotReference: reference,
      deviceSubmittedAt: new Date().toISOString(),
      status: 'PENDING_ANCHOR',
    });
    saveDeviceReceipt('other-user', {
      electionId: 'election-8',
      electionTitle: 'Other User Election',
      ballotReference: 'b'.repeat(64),
      deviceSubmittedAt: new Date().toISOString(),
      status: 'ANCHORED',
    });
    renderWithRoute(<Receipts />, '/voter/receipts', '/voter/receipts');
    expect(screen.getByText('Phase Seven Election')).toBeInTheDocument();
    expect(screen.queryByText('Other User Election')).not.toBeInTheDocument();
  });

  it.each(['PENDING_ANCHOR', 'ANCHORED', 'FINALIZED'] as const)(
    'shows the live %s receipt state after a successful cast',
    async (status) => {
      vi.stubEnv('VITE_ANONYMITY_DELAY_MIN_MS', '0');
      vi.stubEnv('VITE_ANONYMITY_DELAY_MAX_MS', '0');
      storeVotingCredential('receipt-user', 'election-7', new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6]));
      vi.spyOn(votingApi, 'ballotInfo').mockResolvedValue(ballotInfo);
      vi.spyOn(votingApi, 'castAnonymous').mockResolvedValue({ success: true, data: { ballotReference: reference } });
      vi.spyOn(votingApi, 'verifyReceipt').mockResolvedValue(verification(status));

      renderWithRoute(<Vote />, '/voter/elections/election-7/vote', '/voter/elections/:id/vote');
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
      fireEvent.click(screen.getByRole('radio', { name: /Candidate Seven/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Review vote' }));
      fireEvent.click(screen.getByRole('button', { name: 'Submit anonymous ballot' }));

      expect(await screen.findByText(`Status: ${status}`)).toBeInTheDocument();
      expect(screen.getByText('Save this receipt now. It is held on this device only; the server cannot recover it.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Download receipt (JSON)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Print receipt' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Copy reference' })).toBeInTheDocument();
    },
  );

  it.each(['PENDING_ANCHOR', 'ANCHORED', 'FINALIZED', 'MISMATCH'] as const)(
    'renders the public verifier timeline for %s',
    async (status) => {
      vi.spyOn(votingApi, 'verifyReceipt').mockResolvedValue(verification(status));
      renderWithRoute(<VerifyReceipt />, `/verify-receipt/${reference}`, '/verify-receipt/:ballotReference');
      expect(await screen.findByText(status)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Verify a receipt' })).toBeInTheDocument();
      expect(screen.getByText(/does not prove what the ballot contains/i)).toBeInTheDocument();
      if (status === 'MISMATCH') {
        expect(screen.getByText(/integrity check does not match/i)).toBeInTheDocument();
      }
    },
  );

  it('renders published results with a complete text table and numeric percentages', async () => {
    vi.spyOn(votingApi, 'voterResults').mockResolvedValue({
      electionId: 'election-7',
      title: 'Phase Seven Election',
      candidates: [
        { candidateId: 'candidate-1', name: 'Alpha', count: 2, percentage: 66.6667 },
        { candidateId: 'candidate-2', name: 'Beta', count: 1, percentage: 33.3333 },
      ],
      totalValidBallots: 3,
      turnout: { ballots: 4, eligible: 5, percentage: 80 },
      winner: 'Alpha',
      ballotSetHash: 'e'.repeat(64),
      finalizationTxHash: `0x${'f'.repeat(64)}`,
      publishedAt: new Date().toISOString(),
    });
    renderWithRoute(<Results />, '/voter/elections/election-7/results', '/voter/elections/:id/results');
    expect(await screen.findByRole('table', { name: 'Full results data' })).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.textContent === 'Winner: Alpha')).toBeInTheDocument();
    expect(screen.getByText('2 votes (66.7%)')).toBeInTheDocument();
    expect(screen.getByText('4 / 5 (80.0%)')).toBeInTheDocument();
    expect(screen.getByText('Total valid ballots:')).toBeInTheDocument();
  });
});
