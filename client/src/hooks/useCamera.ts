import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraState =
  | 'idle'
  | 'requesting'
  | 'unsupported'
  | 'denied'
  | 'no-device'
  | 'in-use'
  | 'overconstrained'
  | 'security-error'
  | 'ready'
  | 'capturing'
  | 'error';

type CameraPermission = PermissionState | 'unknown';

async function getCameraPermission(): Promise<CameraPermission> {
  if (!navigator.permissions?.query) return 'unknown';
  try {
    const permission = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    return permission.state;
  } catch {
    return 'unknown';
  }
}

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [permissionState, setPermissionState] = useState<CameraPermission>('unknown');
  const cleanedStreams = useRef(new WeakSet<MediaStream>());
  const captureTimers = useRef<number[]>([]);
  const mountedRef = useRef(false);
  const startRequest = useRef(0);
  const [state, setState] = useState<CameraState>('idle');

  const stopStream = useCallback((stream: MediaStream) => {
    if (cleanedStreams.current.has(stream)) return;
    cleanedStreams.current.add(stream);
    stream.getTracks().forEach((track) => track.stop());
  }, []);

  const releaseResources = useCallback(
    (clearPreview: boolean) => {
      captureTimers.current.forEach((timer) => window.clearInterval(timer));
      captureTimers.current = [];
      if (streamRef.current) stopStream(streamRef.current);
      streamRef.current = null;
      if (clearPreview) setCameraStream(null);
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      }
    },
    [stopStream],
  );

  const stop = useCallback(
    (resetState = true) => {
      startRequest.current += 1;
      releaseResources(true);
      if (resetState) setState('idle');
    },
    [releaseResources],
  );

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      if (mountedRef.current) setState('unsupported');
      return;
    }
    if (window.isSecureContext === false) {
      if (mountedRef.current) setState('unsupported');
      return;
    }
    const requestId = ++startRequest.current;
    setState('requesting');
    setPermissionState('unknown');
    let timedOut = false;
    let timeoutId: number | undefined;
    try {
      const permission = await getCameraPermission();
      if (!mountedRef.current || requestId !== startRequest.current) return;
      setPermissionState(permission);
      if (permission === 'denied') {
        setState('denied');
        return;
      }

      const cameraRequest = navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      void cameraRequest.then(
        (resolvedStream) => {
          if (timedOut || !mountedRef.current || requestId !== startRequest.current) {
            stopStream(resolvedStream);
          }
        },
        () => undefined,
      );
      const stream =
        permission === 'granted'
          ? await Promise.race([
              cameraRequest,
              new Promise<never>((_, reject) => {
                timeoutId = window.setTimeout(() => {
                  timedOut = true;
                  reject(new DOMException('Camera request timed out', 'TimeoutError'));
                }, 10_000);
              }),
            ])
          : await cameraRequest;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (!mountedRef.current || requestId !== startRequest.current) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      setCameraStream(stream);
      setState('ready');
    } catch (error) {
      timedOut = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (!mountedRef.current || requestId !== startRequest.current) return;
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') setState('denied');
      else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') setState('no-device');
      else if (name === 'NotReadableError' || name === 'TrackStartError') setState('in-use');
      else if (name === 'OverconstrainedError') setState('overconstrained');
      else if (name === 'SecurityError') setState('security-error');
      else setState('error');
    }
  }, [stopStream]);

  useEffect(() => {
    const video = videoRef.current;
    if (!cameraStream || !video) return;
    let active = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = cameraStream;
    void video.play().catch(() => {
      if (!active || streamRef.current !== cameraStream) return;
      stopStream(cameraStream);
      streamRef.current = null;
      setCameraStream(null);
      setState('error');
    });
    return () => {
      active = false;
      video.pause();
      if (video.srcObject === cameraStream) video.srcObject = null;
    };
  }, [cameraStream, stopStream]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseResources(false);
    };
  }, [releaseResources]);

  const captureFrame = useCallback(async (maxWidth = 640, quality = 0.82): Promise<Blob | null> => {
    if (!videoRef.current) return null;
    const video = videoRef.current;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
    const canvas = document.createElement('canvas');
    const width = Math.min(video.videoWidth || 640, maxWidth);
    const height = Math.round(width * ((video.videoHeight || 480) / (video.videoWidth || 640)));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable');
    context.translate(width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0, width, height);
    return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  }, []);

  const captureBurst = useCallback(
    async (count = 12, intervalMs = 240): Promise<Blob[]> => {
      if (!videoRef.current) return [];
      setState('capturing');
      const frames: Blob[] = [];
      try {
        for (let index = 0; index < count; index += 1) {
          const frame = await captureFrame();
          if (frame) frames.push(frame);
          await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
        }
        return frames;
      } finally {
        stop(false);
        setState('idle');
      }
    },
    [captureFrame, stop],
  );

  return { videoRef, state, permissionState, start, stop, captureFrame, captureBurst };
}
