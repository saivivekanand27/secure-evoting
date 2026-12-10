import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyFacePosition, useFacePosition } from '@/hooks/useFacePosition';

const detectorMocks = vi.hoisted(() => ({
  detectForVideo: vi.fn(),
  close: vi.fn(),
  forVisionTasks: vi.fn(),
  createFromOptions: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FaceLandmarker: { createFromOptions: detectorMocks.createFromOptions },
  FilesetResolver: { forVisionTasks: detectorMocks.forVisionTasks },
}));

describe('useFacePosition', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    detectorMocks.forVisionTasks.mockResolvedValue({});
    detectorMocks.createFromOptions.mockResolvedValue({
      detectForVideo: detectorMocks.detectForVideo,
      close: detectorMocks.close,
    });
    detectorMocks.detectForVideo.mockReturnValue({
      faceLandmarks: [
        [
          { x: 0.25, y: 0.25 },
          { x: 0.75, y: 0.75 },
        ],
      ],
    });
  });

  it('classifies local face positions without sending preview frames to an API', async () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'readyState', {
      configurable: true,
      value: HTMLMediaElement.HAVE_CURRENT_DATA,
    });
    Object.defineProperty(video, 'videoWidth', { configurable: true, value: 640 });
    const videoRef = { current: video };
    const { result, unmount } = renderHook(() => useFacePosition(videoRef, true));

    await waitFor(() => expect(result.current).toBe('CENTERED'));

    expect(detectorMocks.forVisionTasks).toHaveBeenCalledWith('/mediapipe/wasm');
    expect(detectorMocks.createFromOptions).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        baseOptions: { modelAssetPath: '/models/face_landmarker.task' },
        runningMode: 'VIDEO',
        numFaces: 2,
      }),
    );
    expect(detectorMocks.detectForVideo).toHaveBeenCalledWith(video, expect.any(Number));
    unmount();
    expect(detectorMocks.close).toHaveBeenCalledOnce();
  });

  it('handles missing and multiple faces', () => {
    expect(classifyFacePosition([])).toBe('NO_FACE');
    expect(classifyFacePosition([[{ x: 0, y: 0 }], [{ x: 0, y: 0 }]])).toBe('MULTIPLE_FACES');
  });
});
