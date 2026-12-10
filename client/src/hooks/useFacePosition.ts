import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { useEffect, useState, type RefObject } from 'react';

export type FacePositionStatus =
  | 'CHECKING'
  | 'UNAVAILABLE'
  | 'CENTERED'
  | 'NO_FACE'
  | 'MULTIPLE_FACES'
  | 'OFF_CENTER'
  | 'TOO_SMALL'
  | 'TOO_LARGE';

type Landmark = { x: number; y: number };

export function classifyFacePosition(
  faces: Landmark[][],
): Exclude<FacePositionStatus, 'CHECKING' | 'UNAVAILABLE'> {
  if (faces.length === 0) return 'NO_FACE';
  if (faces.length > 1) return 'MULTIPLE_FACES';

  const landmarks = faces[0] ?? [];
  if (landmarks.length === 0) return 'NO_FACE';
  const left = Math.min(...landmarks.map(({ x }) => x));
  const right = Math.max(...landmarks.map(({ x }) => x));
  const top = Math.min(...landmarks.map(({ y }) => y));
  const bottom = Math.max(...landmarks.map(({ y }) => y));
  const area = (right - left) * (bottom - top);

  if (area < 0.18) return 'TOO_SMALL';
  if (area > 0.95) return 'TOO_LARGE';
  if (Math.abs((left + right) / 2 - 0.5) > 0.08 || Math.abs((top + bottom) / 2 - 0.5) > 0.08) {
    return 'OFF_CENTER';
  }
  return 'CENTERED';
}

export function useFacePosition(videoRef: RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const [status, setStatus] = useState<FacePositionStatus>('CHECKING');

  useEffect(() => {
    if (!enabled) {
      setStatus('CHECKING');
      return;
    }

    let active = true;
    let detector: FaceLandmarker | undefined;
    let timer: number | undefined;
    setStatus('CHECKING');

    const detect = () => {
      if (!active || !detector) return;
      const video = videoRef.current;
      if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        const result = detector.detectForVideo(video, performance.now());
        if (active) setStatus(classifyFacePosition(result.faceLandmarks));
      }
      if (active) timer = window.setTimeout(detect, 250);
    };

    const initialize = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        const created = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: '/models/face_landmarker.task' },
          runningMode: 'VIDEO',
          numFaces: 2,
        });
        if (!active) {
          created.close();
          return;
        }
        detector = created;
        detect();
      } catch {
        if (active) setStatus('UNAVAILABLE');
      }
    };

    void initialize();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      detector?.close();
    };
  }, [enabled, videoRef]);

  return status;
}
