import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Authentication from '@/pages/voter/Authentication';
import { authPhase4Api } from '@/services/authPhase4';
import { faceApi } from '@/services/face';

vi.mock('@/components/face/CameraCapture', () => ({
  CameraCapture: ({ onCapture }: { onCapture: (frames: Blob[]) => void }) => (
    <button type="button" onClick={() => onCapture([new Blob(['frame'])])}>Capture frames</button>
  ),
}));

describe('Authentication face verification', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows low-quality feedback and lets the voter start a fresh challenge', async () => {
    const challenge = { challengeId: 'challenge-1', expiresAt: new Date().toISOString() };
    vi.spyOn(authPhase4Api, 'assurance').mockResolvedValue({
      passwordVerified: true,
      faceStatus: 'NOT_VERIFIED',
      otpStatus: 'NOT_STARTED',
      grantValid: false,
      grantExpiresAt: null,
      activeBlock: null,
      requiredAction: 'FACE_VERIFY',
    });
    vi.spyOn(faceApi, 'challenge').mockResolvedValue(challenge);
    vi.spyOn(faceApi, 'verify').mockRejectedValue({
      response: { data: { error: { message: 'Face verification could not be completed', details: { reason: 'LOW_QUALITY' } } } },
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={['/voter/authentication']}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="/voter/authentication" element={<Authentication />} />
            <Route path="/voter/dashboard" element={<p>Voter dashboard</p>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Start face verification' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Capture frames' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Too few clear face frames/i);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start face verification' })).toBeInTheDocument());
  });

  it('redirects to the dashboard after OTP verification succeeds', async () => {
    vi.spyOn(authPhase4Api, 'assurance').mockResolvedValue({
      passwordVerified: true,
      faceStatus: 'VERIFIED',
      otpStatus: 'PENDING',
      grantValid: false,
      grantExpiresAt: null,
      activeBlock: null,
      requiredAction: 'OTP_VERIFY',
    });
    vi.spyOn(authPhase4Api, 'sendOtp').mockResolvedValue({
      challengeId: 'challenge-2',
      maskedEmail: 'v***@example.test',
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      resendAvailableAt: new Date(Date.now() + 60_000).toISOString(),
      attemptsRemaining: 5,
    });
    vi.spyOn(authPhase4Api, 'verifyOtp').mockResolvedValue({
      verified: true,
      grantExpiresAt: new Date(Date.now() + 8 * 60_000).toISOString(),
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={['/voter/authentication']}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="/voter/authentication" element={<Authentication />} />
            <Route path="/voter/dashboard" element={<p>Voter dashboard</p>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Send one-time code' }));
    fireEvent.change(await screen.findByLabelText('One-time code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }));

    expect(await screen.findByText('Voter dashboard')).toBeInTheDocument();
  });
});
