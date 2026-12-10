import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VoterLogin from '@/pages/voter/Login';

const { loginMock } = vi.hoisted(() => ({ loginMock: vi.fn() }));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ login: loginMock }),
  getApiErrorMessage: () => 'Login failed',
}));

describe('Voter login flow', () => {
  afterEach(() => vi.resetAllMocks());

  it('sends a successful voter login to authentication before the dashboard', async () => {
    loginMock.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/voter/login']}>
        <Routes>
          <Route path="/voter/login" element={<VoterLogin />} />
          <Route path="/voter/authentication" element={<p>Secure authentication</p>} />
          <Route path="/voter/dashboard" element={<p>Voter dashboard</p>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Email or Voter ID/), { target: { value: 'VOT-123456' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(await screen.findByText('Secure authentication')).toBeInTheDocument();
    expect(loginMock).toHaveBeenCalledWith('VOT-123456', 'password', 'voter');
  });
});
