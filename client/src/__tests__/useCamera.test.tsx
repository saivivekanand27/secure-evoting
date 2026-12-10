import { act, render, renderHook, waitFor } from '@testing-library/react';
import { StrictMode, useEffect, useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useCamera } from '@/hooks/useCamera';

function mediaStreamWithTrack() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}

describe('useCamera', () => {
  it('does not time out while the browser is waiting for permission', async () => {
    vi.useFakeTimers();
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => undefined));
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) },
    });
    const { result } = renderHook(() => useCamera());

    await act(async () => {
      void result.current.start();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(20_000);
    });

    expect(getUserMedia).toHaveBeenCalledWith({
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });
    expect(result.current.permissionState).toBe('prompt');
    expect(result.current.state).toBe('requesting');
    vi.useRealTimers();
  });

  it('times out a pending camera request after permission is already granted', async () => {
    vi.useFakeTimers();
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => undefined));
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'granted' }) },
    });
    const { result } = renderHook(() => useCamera());

    let startPromise: Promise<void>;
    await act(async () => {
      startPromise = result.current.start();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(10_000);
      await startPromise;
    });

    expect(result.current.state).toBe('error');
    vi.useRealTimers();
  });

  it('reports a busy camera as an in-use error', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValue(new DOMException('Camera busy', 'NotReadableError')),
      },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'granted' }) },
    });
    const { result } = renderHook(() => useCamera());

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.state).toBe('in-use');
  });

  it('keeps the in-flight auto-start alive through StrictMode effect replay', async () => {
    const { stream } = mediaStreamWithTrack();
    let resolveStream!: (value: MediaStream) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        }),
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'granted' }) },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);

    function StrictCameraProbe() {
      const { state, start, videoRef } = useCamera();
      const started = useRef(false);
      useEffect(() => {
        if (started.current) return;
        started.current = true;
        void start();
      }, [start]);
      return (
        <>
          <output>{state}</output>
          <video ref={videoRef} />
        </>
      );
    }

    const { container } = render(
      <StrictMode>
        <StrictCameraProbe />
      </StrictMode>,
    );
    const video = container.querySelector('video');
    if (!video) throw new Error('Video element was not rendered');
    Object.defineProperty(video, 'srcObject', { configurable: true, writable: true, value: null });
    Object.defineProperty(video, 'play', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    Object.defineProperty(video, 'pause', { configurable: true, value: vi.fn() });

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    await act(async () => {
      resolveStream(stream);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('output')).toHaveTextContent('ready');
    expect(video.srcObject).toBe(stream);
  });

  it('reports camera access as unsupported on insecure origins', async () => {
    const originalSecureContext = window.isSecureContext;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    });
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: false,
    });
    const { result } = renderHook(() => useCamera());

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.state).toBe('unsupported');
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: originalSecureContext,
    });
  });

  it('stops active camera tracks when the hook unmounts', async () => {
    const { stream, track } = mediaStreamWithTrack();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });
    const { result, unmount } = renderHook(() => useCamera());

    await act(async () => {
      await result.current.start();
    });
    unmount();

    expect(track.stop).toHaveBeenCalledOnce();
  });

  it('stops a camera stream that arrives after unmount', async () => {
    const { stream, track } = mediaStreamWithTrack();
    let resolveStream!: (value: MediaStream) => void;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(
          () =>
            new Promise<MediaStream>((resolve) => {
              resolveStream = resolve;
            }),
        ),
      },
    });
    const { result, unmount } = renderHook(() => useCamera());
    act(() => {
      void result.current.start();
    });
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());
    unmount();

    await act(async () => {
      resolveStream(stream);
      await Promise.resolve();
    });

    expect(track.stop).toHaveBeenCalledOnce();
  });
});
