import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ChallengeInstruction } from '@/components/face/ChallengeInstruction';
import { CameraCapture } from '@/components/face/CameraCapture';

describe('face UI', () => {
  it('explains match-only verification and discloses photo spoofing', () => {
    render(<ChallengeInstruction />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Keep your face centered while we compare it with your enrolled face.',
    );
    expect(screen.getByRole('status')).toHaveTextContent(/photo shown on a screen may pass/i);
  });

  it('shows manual capture and accessible positioning status', () => {
    render(<CameraCapture onCapture={vi.fn()} disabled />);
    expect(screen.getByRole('status')).toHaveTextContent('Processing captured frames...');
  });

  it('starts the camera automatically and shows camera permission guidance', async () => {
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => undefined));
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    render(<CameraCapture onCapture={vi.fn()} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    expect(screen.getAllByText(/Waiting for browser camera permission/i)).toHaveLength(2);
  });
});
