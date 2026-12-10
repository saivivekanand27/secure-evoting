import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraCapture } from '@/components/face/CameraCapture';

const cameraMocks = vi.hoisted(() => ({
  useCamera: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  captureBurst: vi.fn(),
  faceStatus: 'CENTERED' as 'CENTERED' | 'NO_FACE' | 'UNAVAILABLE',
}));

vi.mock('@/hooks/useCamera', () => ({ useCamera: cameraMocks.useCamera }));
vi.mock('@/hooks/useFacePosition', () => ({
  useFacePosition: () => cameraMocks.faceStatus,
}));

describe('CameraCapture', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    cameraMocks.faceStatus = 'CENTERED';
    cameraMocks.start.mockResolvedValue(undefined);
    cameraMocks.stop.mockImplementation(() => undefined);
    cameraMocks.captureBurst.mockResolvedValue([
      new Blob(['captured-frame'], { type: 'image/jpeg' }),
    ]);
    cameraMocks.useCamera.mockReturnValue({
      videoRef: { current: null },
      state: 'ready',
      start: cameraMocks.start,
      stop: cameraMocks.stop,
      captureBurst: cameraMocks.captureBurst,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-captures only captured frames after centered positioning is announced', async () => {
    const onCapture = vi.fn();
    const { container } = render(<CameraCapture onCapture={onCapture} />);

    expect(cameraMocks.start).toHaveBeenCalledOnce();
    const positioningStatus = screen.getByRole('status');
    expect(positioningStatus).toHaveAttribute('aria-live', 'polite');
    expect(positioningStatus).toHaveTextContent('Face centered. Capture starts in 3...');
    expect(container.querySelector('[aria-hidden="true"]')).toHaveClass(
      'motion-reduce:animate-none',
      'motion-reduce:transition-none',
    );
    expect(screen.getByRole('button', { name: 'Capture manually' })).toBeEnabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(cameraMocks.captureBurst).toHaveBeenCalledOnce();
    expect(onCapture).toHaveBeenCalledWith([expect.objectContaining({ type: 'image/jpeg' })]);
  });

  it('provides a manual fallback when browser positioning is unavailable', () => {
    cameraMocks.faceStatus = 'UNAVAILABLE';
    render(<CameraCapture onCapture={vi.fn()} />);

    expect(screen.getByRole('status')).toHaveTextContent(
      /Automatic face positioning is unavailable/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Capture manually' }));
    expect(cameraMocks.captureBurst).toHaveBeenCalledOnce();
  });

  it('does not retry automatically after a camera error and offers a retry button', () => {
    cameraMocks.useCamera.mockReturnValue({
      videoRef: { current: null },
      state: 'in-use',
      permissionState: 'granted',
      start: cameraMocks.start,
      stop: cameraMocks.stop,
      captureBurst: cameraMocks.captureBurst,
    });
    render(<CameraCapture onCapture={vi.fn()} />);

    expect(cameraMocks.start).toHaveBeenCalledOnce();
    const retryButton = screen.getByRole('button', { name: 'Retry camera' });
    expect(retryButton).toBeEnabled();
    fireEvent.click(retryButton);
    expect(cameraMocks.start).toHaveBeenCalledTimes(2);
  });

  it('times out automatic capture after 15 seconds and keeps manual capture available', async () => {
    cameraMocks.faceStatus = 'NO_FACE';
    render(<CameraCapture onCapture={vi.fn()} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(screen.getByRole('status')).toHaveTextContent(/Automatic positioning timed out/);
    fireEvent.click(screen.getByRole('button', { name: 'Capture manually' }));
    expect(cameraMocks.captureBurst).toHaveBeenCalledOnce();
  });
});
