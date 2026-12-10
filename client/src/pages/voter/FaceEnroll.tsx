import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import { CameraCapture } from '@/components/face/CameraCapture';
import { ChallengeInstruction } from '@/components/face/ChallengeInstruction';
import { faceApi, type FaceChallenge } from '@/services/face';

const consentVersion = 'face-consent-v1';

const reasonGuidance: Record<string, string> = {
  NO_FACE: 'No usable face was detected. Improve lighting and place one face in the oval guide.',
  MULTIPLE_FACES: 'Only one person should be visible during capture.',
  LOW_QUALITY: 'Too few clear face frames were usable. Improve lighting and keep your face centered and still.',
  DUPLICATE_FACE: 'This face appears to belong to another account. Stop and contact an administrator.',
  NOT_MATCHED: 'The captured face did not match the enrollment.',
};

export default function FaceEnroll() {
  const [consent, setConsent] = useState(false);
  const [challenge, setChallenge] = useState<FaceChallenge | null>(null);
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmConsent, setConfirmConsent] = useState(false);
  const queryClient = useQueryClient();

  const challengeMutation = useMutation({ mutationFn: () => faceApi.challenge('ENROLLMENT'), onSuccess: (data) => { setChallenge(data); setError(''); }, onError: (err: unknown) => setError((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'Could not start face enrollment') });
  const registerMutation = useMutation({
    mutationFn: (frames: Blob[]) => faceApi.register(challenge!.challengeId, consent, consentVersion, password || undefined, frames),
    onSuccess: () => { setMessage('Face profile enrolled successfully.'); setChallenge(null); queryClient.invalidateQueries({ queryKey: ['face-status'] }); },
    onError: (err: unknown) => {
      const body = (err as { response?: { data?: { error?: { details?: { reason?: string }; message?: string } } } }).response?.data?.error;
      const reason = body?.details?.reason;
      setError(reason ? reasonGuidance[reason] ?? body?.message ?? 'Enrollment failed' : body?.message ?? 'Enrollment failed');
      setChallenge(null);
    },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><h1 className="text-2xl font-bold text-slate-900">Enroll Face</h1><p className="mt-1 text-sm text-slate-500">Enrollment does not enable OTP or voting yet.</p></div>
      <Card padding="lg">
        <h2 className="text-base font-semibold text-slate-900">Informed consent</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">I consent to capture a live camera burst for face enrollment. The system extracts a mathematical template, encrypts it, and does not store the capture photos. The template is used for duplicate detection and future identity verification. I understand it can be deleted by me or reset by an administrator.</p>
        <label className="mt-4 flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1" /><span>I give explicit consent for this face enrollment.</span></label>
      </Card>
      {consent && (
        <Card padding="lg" className="space-y-5">
          {existingPasswordNeededPlaceholder(password, setPassword)}
          {!challenge ? <Button onClick={() => setConfirmConsent(true)}>Continue to camera</Button> : <><ChallengeInstruction /><CameraCapture disabled={registerMutation.isPending} onCapture={(frames) => registerMutation.mutate(frames)} /></>}
          {registerMutation.isPending && <p className="text-sm text-slate-500">Analyzing frames securely...</p>}
        </Card>
      )}
      {message && <Alert variant="success">{message}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}
      <ConfirmDialog isOpen={confirmConsent} onClose={() => setConfirmConsent(false)} title="Confirm face capture" description="Only a mathematical face template will be stored. Captured frames are processed in memory and will not be retained." confirmLabel="Continue" onConfirm={() => { setConfirmConsent(false); challengeMutation.mutate(); }} />
    </div>
  );
}

function existingPasswordNeededPlaceholder(password: string, setPassword: (value: string) => void) {
  return <details className="rounded-md border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium text-slate-700">Re-enrolling or replacing a profile?</summary><div className="mt-3"><Input label="Current password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></div></details>;
}
