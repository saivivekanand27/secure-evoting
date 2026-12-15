import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Vote from '@/pages/voter/Vote';
import { storeVotingCredential } from '@/lib/votingCrypto';
import { votingApi, type BallotInfo } from '@/services/voting';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'voter-1' } }),
}));

const ballotInfo: BallotInfo = {
  electionId: 'election-1',
  title: 'Test Election',
  effectiveStatus: 'ACTIVE',
  eligible: true,
  candidates: [{
    id: 'candidate-1',
    name: 'Candidate One',
    party: null,
    position: null,
    bio: null,
    photoKey: null,
  }],
  participationState: 'CREDENTIAL_ISSUED',
  grantValid: false,
  grantExpiresAt: null,
  signingPublicKey: null,
  suite: null,
};

function renderVote() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={['/voter/elections/election-1/vote']}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/voter/elections/:id/vote" element={<Vote />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

async function submitSelectedBallot() {
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  fireEvent.click(screen.getByRole('radio', { name: /Candidate One/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Review vote' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit anonymous ballot' }));
}

describe('voter ballot submission recovery', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('resumes the same stored credential after a refresh during anonymous submission', async () => {
    storeVotingCredential('voter-1', 'election-1', new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6]));
    vi.stubEnv('VITE_ANONYMITY_DELAY_MIN_MS', '0');
    vi.stubEnv('VITE_ANONYMITY_DELAY_MAX_MS', '0');
    vi.spyOn(votingApi, 'ballotInfo').mockResolvedValue(ballotInfo);
    vi.spyOn(votingApi, 'verifyReceipt').mockResolvedValue({
      status: 'PENDING_ANCHOR',
      chain: null,
      checks: {
        databaseBallot: true,
        batchConfirmed: false,
        chainEvent: 'MISSING',
        ciphertextMatches: null,
        ballotHashMatches: null,
        electionFinalized: null,
      },
    });
    const requests: Parameters<typeof votingApi.castAnonymous>[0][] = [];
    type CastResponse = Awaited<ReturnType<typeof votingApi.castAnonymous>>;
    let finishFirstRequest: ((result: CastResponse) => void) | undefined;
    vi.spyOn(votingApi, 'castAnonymous')
      .mockImplementationOnce((body) => {
        requests.push(body);
        return new Promise((resolve) => { finishFirstRequest = resolve; });
      })
      .mockImplementationOnce((body) => {
        requests.push(body);
        return Promise.resolve({
          success: false,
          error: { code: 'ALREADY_CAST', message: 'Already recorded', details: { ballotReference: 'a'.repeat(64) } },
        });
      });
    const authorize = vi.spyOn(votingApi, 'authorize');

    const firstRender = renderVote();
    await submitSelectedBallot();
    expect(await screen.findByText('Submitting ballot anonymously')).toBeInTheDocument();
    firstRender.unmount();

    renderVote();
    await submitSelectedBallot();
    expect(await screen.findByText('Your ballot receipt')).toBeInTheDocument();
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    expect(authorize).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(1);

    finishFirstRequest?.({
      success: false,
      error: { code: 'ALREADY_CAST', message: 'Already recorded', details: { ballotReference: 'a'.repeat(64) } },
    });
  });

  it('uses the configured randomized delay before the anonymous cast request', async () => {
    storeVotingCredential('voter-1', 'election-1', new Uint8Array([7, 8]), new Uint8Array([9, 10]));
    vi.stubEnv('VITE_ANONYMITY_DELAY_MIN_MS', '10');
    vi.stubEnv('VITE_ANONYMITY_DELAY_MAX_MS', '20');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.spyOn(votingApi, 'ballotInfo').mockResolvedValue(ballotInfo);
    vi.spyOn(votingApi, 'verifyReceipt').mockResolvedValue({
      status: 'PENDING_ANCHOR',
      chain: null,
      checks: {
        databaseBallot: true,
        batchConfirmed: false,
        chainEvent: 'MISSING',
        ciphertextMatches: null,
        ballotHashMatches: null,
        electionFinalized: null,
      },
    });
    type CastResponse = Awaited<ReturnType<typeof votingApi.castAnonymous>>;
    let finishCast: ((result: CastResponse) => void) | undefined;
    const cast = vi.spyOn(votingApi, 'castAnonymous').mockImplementation(() =>
      new Promise((resolve) => { finishCast = resolve; }),
    );
    const timeout = vi.spyOn(window, 'setTimeout');

    renderVote();
    await submitSelectedBallot();

    expect(await screen.findByText('Waiting briefly before submitting anonymously')).toBeInTheDocument();
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 10);
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 30));
    });
    expect(cast).toHaveBeenCalledOnce();
    expect(await screen.findByText('Submitting ballot anonymously')).toBeInTheDocument();
    act(() => finishCast?.({ success: true, data: { ballotReference: 'b'.repeat(64) } }));
    expect(cast).toHaveBeenCalledOnce();
    expect(await screen.findByText('Your ballot receipt')).toBeInTheDocument();
  });
});
