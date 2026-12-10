import { useCamera, type CameraState } from '@/hooks/useCamera';
import { useFacePosition, type FacePositionStatus } from '@/hooks/useFacePosition';
import { Button } from '@/components/ui/Button';
import { useCallback, useEffect, useRef, useState } from 'react';

const guidance: Record<CameraState, string> = {
  idle: 'Camera is not active.',
  requesting: 'Waiting for camera access.',
  unsupported:
    'Camera access is unavailable. Open this app through http://localhost:5173 and use HTTPS or localhost for a forwarded/remote address.',
  denied: 'Camera permission was denied. Enable it in browser site settings and try again.',
  'no-device': 'No camera was found. Connect a webcam and try again.',
  'in-use': 'The camera is busy in another application or tab. Close it and retry.',
  overconstrained:
    'The camera could not meet the requested settings. Try another camera and retry.',
  'security-error':
    'Browser security settings blocked camera access. Use HTTPS or localhost and allow camera access.',
  ready: 'Position your face inside the guide.',
  capturing: 'Capture in progress.',
  error:
    'The camera could not start. Close other camera apps or tabs, reconnect the camera, and retry.',
};

const locationGuidance: Record<FacePositionStatus, string> = {
  CHECKING: 'Checking face position...',
  UNAVAILABLE: 'Automatic face positioning is unavailable. Capture manually or restart the camera.',
  CENTERED: 'Face centered. Capture will start automatically in a moment.',
  NO_FACE: 'No face detected. Move into the oval guide.',
  MULTIPLE_FACES: 'Only one face should be visible.',
  OFF_CENTER: 'Move your face to the center of the oval.',
  TOO_SMALL: 'Move closer to the camera.',
  TOO_LARGE: 'Move farther from the camera.',
};

export function CameraCapture({
  onCapture,
  disabled = false,
}: {
  onCapture: (frames: Blob[]) => void;
  disabled?: boolean;
}) {
  const { videoRef, state, permissionState, start, stop, captureBurst } = useCamera();
  const [captureError, setCaptureError] = useState('');
  const [automaticCaptureTimedOut, setAutomaticCaptureTimedOut] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const autoStartAttempted = useRef(false);
  const captureInProgress = useRef(false);
  const countdownTimer = useRef<number | null>(null);
  const onCaptureRef = useRef(onCapture);
  onCaptureRef.current = onCapture;
  const faceStatus = useFacePosition(videoRef, state === 'ready' && !disabled);
  const faceStatusRef = useRef(faceStatus);
  faceStatusRef.current = faceStatus;

  const clearCountdown = useCallback(() => {
    if (countdownTimer.current !== null) {
      window.clearInterval(countdownTimer.current);
      countdownTimer.current = null;
    }
    setCountdown(null);
  }, []);

  const capture = useCallback(async () => {
    if (captureInProgress.current || disabled) return;
    captureInProgress.current = true;
    clearCountdown();
    setCaptureError('');
    try {
      const frames = await captureBurst();
      if (frames.length === 0) {
        setCaptureError('No camera frames were captured. Check camera permissions and try again.');
        return;
      }
      onCaptureRef.current(frames);
    } catch {
      setCaptureError(
        'The camera could not produce usable frames. Restart the camera and try again.',
      );
    } finally {
      captureInProgress.current = false;
    }
  }, [captureBurst, clearCountdown, disabled]);

  useEffect(() => {
    if (disabled || autoStartAttempted.current) return;
    autoStartAttempted.current = true;
    void start();
  }, [disabled, start]);

  useEffect(() => {
    if (state !== 'ready' && state !== 'capturing') {
      clearCountdown();
    }
  }, [clearCountdown, state]);

  useEffect(() => {
    if (state !== 'ready' || disabled) {
      setAutomaticCaptureTimedOut(false);
      return;
    }
    const timeout = window.setTimeout(() => {
      if (faceStatusRef.current !== 'CENTERED') setAutomaticCaptureTimedOut(true);
    }, 15_000);
    return () => window.clearTimeout(timeout);
  }, [disabled, state]);

  useEffect(() => {
    if (
      faceStatus !== 'CENTERED' ||
      state !== 'ready' ||
      disabled ||
      automaticCaptureTimedOut ||
      captureInProgress.current ||
      countdownTimer.current !== null
    )
      return;
    let secondsRemaining = 3;
    setCountdown(secondsRemaining);
    countdownTimer.current = window.setInterval(() => {
      secondsRemaining -= 1;
      if (secondsRemaining <= 0) {
        clearCountdown();
        void capture();
      } else {
        setCountdown(secondsRemaining);
      }
    }, 1000);
  }, [automaticCaptureTimedOut, capture, clearCountdown, disabled, faceStatus, state]);

  useEffect(
    () => () => {
      if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
    },
    [],
  );

  const centered = faceStatus === 'CENTERED';
  const cameraGuidance =
    state === 'requesting' && permissionState === 'prompt'
      ? 'Choose Allow in the browser camera prompt. Camera access is waiting for your response.'
      : state === 'requesting' && permissionState === 'unknown'
        ? 'Waiting for browser camera permission. If no prompt appeared, allow camera access in site settings.'
        : guidance[state];

  return (
    <div className="space-y-4">
      <div className="relative mx-auto aspect-[4/3] max-w-lg overflow-hidden rounded-md bg-slate-950">
        <video
          ref={videoRef}
          muted
          playsInline
          className="h-full w-full -scale-x-100 object-cover"
        />
        {disabled && (
          <div
            role="status"
            className="absolute inset-0 flex items-center justify-center bg-slate-950/80 px-6 text-center text-sm text-slate-100"
          >
            Processing captured frames...
          </div>
        )}
        {!disabled && state !== 'capturing' && state !== 'ready' && (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-slate-200">
            {cameraGuidance}
          </div>
        )}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 h-[72%] w-[48%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-4 motion-reduce:animate-none motion-reduce:transition-none ${centered ? 'border-emerald-400' : 'border-red-500'}`}
          style={{
            boxShadow: centered
              ? '0 0 24px rgba(52,211,153,.85), 0 0 0 9999px rgba(15,23,42,.35)'
              : '0 0 18px rgba(239,68,68,.75), 0 0 0 9999px rgba(15,23,42,.35)',
          }}
        />
      </div>
      {!disabled && (
        <p className="text-sm text-slate-600" role="status" aria-live="polite" aria-atomic="true">
          {state === 'ready'
            ? automaticCaptureTimedOut
              ? 'Automatic positioning timed out. Use Capture manually or restart the camera.'
              : countdown === null
                ? locationGuidance[faceStatus]
                : `Face centered. Capture starts in ${countdown}...`
            : state === 'capturing'
              ? 'Capturing face. Stay centered.'
              : cameraGuidance}
        </p>
      )}
      {captureError && (
        <p className="text-sm text-red-600" role="alert">
          {captureError}
        </p>
      )}
      <div className="flex gap-3">
        {state === 'requesting' ? (
          <Button type="button" isLoading disabled>
            {permissionState === 'prompt'
              ? 'Waiting for camera permission...'
              : 'Starting camera...'}
          </Button>
        ) : state === 'idle' ||
          state === 'error' ||
          state === 'unsupported' ||
          state === 'denied' ||
          state === 'no-device' ||
          state === 'in-use' ||
          state === 'overconstrained' ||
          state === 'security-error' ? (
          <Button type="button" onClick={() => void start()} disabled={disabled}>
            {state === 'idle' ? 'Start camera' : 'Retry camera'}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              onClick={() => void capture()}
              disabled={disabled || state !== 'ready'}
            >
              Capture manually
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => stop()}
              disabled={state === 'capturing'}
            >
              Stop camera
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
