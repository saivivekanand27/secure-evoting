import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CameraCapture } from '@/components/face/CameraCapture';
import { ChallengeInstruction } from '@/components/face/ChallengeInstruction';
import { faceApi, type FaceChallenge } from '@/services/face';
import { authPhase4Api, type OtpChallengeInfo } from '@/services/authPhase4';

const faceFailureGuidance: Record<string, string> = {
  NO_FACE: 'No face was detected. Improve lighting and keep one face visible.',
  MULTIPLE_FACES: 'Only one person may appear in the frame.',
  LOW_QUALITY: 'Too few clear face frames were usable. Improve lighting and keep your face centered and still.',
  NOT_MATCHED: 'The captured face did not match the enrolled profile.',
};

function countdown(end: string, nowTick: number) {
  const seconds = Math.max(0, Math.ceil((new Date(end).getTime() - nowTick) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function Authentication() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const assuranceQuery = useQuery({ queryKey: ['assurance'], queryFn: authPhase4Api.assurance });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [challenge, setChallenge] = useState<FaceChallenge | null>(null);
  const [otp, setOtp] = useState<OtpChallengeInfo | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [grantExpiresAt, setGrantExpiresAt] = useState<string | null>(null);
  const [tick, setTick] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (assuranceQuery.data?.faceStatus === 'VERIFIED' && step === 1) setStep(2);
  }, [assuranceQuery.data, step]);

  useEffect(() => {
    const assurance = assuranceQuery.data;
    if (assurance?.grantValid && assurance.faceStatus === 'VERIFIED' && assurance.otpStatus === 'VERIFIED') {
      navigate('/voter/dashboard', { replace: true });
    }
  }, [assuranceQuery.data, navigate]);

  const faceChallengeMutation = useMutation({
    mutationFn: () => faceApi.challenge('VERIFICATION'),
    onSuccess: (result) => { setChallenge(result); setError(''); },
    onError: (err: unknown) => setError((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'Could not start face verification'),
  });
  const faceVerifyMutation = useMutation({
    mutationFn: (frames: Blob[]) => faceApi.verify(challenge!.challengeId, frames),
    onSuccess: async () => {
      setChallenge(null);
      setError('');
      setStep(2);
      await queryClient.invalidateQueries({ queryKey: ['assurance'] });
    },
    onError: (err: unknown) => {
      const body = (err as { response?: { data?: { error?: { details?: { reason?: string }; message?: string } } } }).response?.data?.error;
      const reason = body?.details?.reason;
      setError(reason ? faceFailureGuidance[reason] ?? body?.message ?? 'Face verification failed. Please try again.' : body?.message ?? 'Face verification failed. Please try again.');
      setChallenge(null);
    },
  });
  const otpMutation = useMutation({
    mutationFn: () => authPhase4Api.sendOtp(),
    onSuccess: (result) => { setOtp(result); setCode(''); setError(''); },
    onError: (err: unknown) => setError((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'OTP delivery failed'),
  });
  const verifyOtpMutation = useMutation({
    mutationFn: () => authPhase4Api.verifyOtp(otp!.challengeId, code),
    onSuccess: async (result) => {
      setGrantExpiresAt(result.grantExpiresAt);
      setStep(3);
      await queryClient.invalidateQueries({ queryKey: ['assurance'] });
      navigate('/voter/dashboard', { replace: true });
    },
    onError: (err: unknown) => setError((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'The code could not be verified'),
  });

  if (assuranceQuery.isLoading) return <Card padding="lg">Loading authentication status...</Card>;
  const assurance = assuranceQuery.data;
  if (assurance?.activeBlock) {
    return <Card padding="lg"><h1 className="text-xl font-bold">Account temporarily blocked</h1><p className="mt-2 text-sm text-slate-600">Retry after {new Date(assurance.activeBlock.blockedUntil).toLocaleString()}.</p></Card>;
  }

  const resendReady = otp ? tick >= new Date(otp.resendAvailableAt).getTime() : false;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Secure Authentication</h1>
        <p className="mt-1 text-sm text-slate-600">Complete password, face, and OTP verification. This grant does not enable voting yet.</p>
      </div>
      <ol className="grid grid-cols-3 gap-2" aria-label="Authentication progress">
        {['Face', 'OTP', 'Complete'].map((label, index) => (
          <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className={`rounded-md border p-3 text-center text-sm ${step === index + 1 ? 'border-primary-500 bg-primary-50 text-primary-800' : 'border-slate-200 text-slate-500'}`}>{index + 1}. {label}</li>
        ))}
      </ol>
      {error && <Alert variant="error">{error}</Alert>}
      {step === 1 && (
        <Card padding="lg">
          {!challenge ? <Button onClick={() => faceChallengeMutation.mutate()} isLoading={faceChallengeMutation.isPending}>Start face verification</Button> :
            <div className="space-y-4"><ChallengeInstruction /><CameraCapture onCapture={(frames) => faceVerifyMutation.mutate(frames)} disabled={faceVerifyMutation.isPending} />{faceVerifyMutation.isPending && <p role="status" className="text-sm text-slate-500">Verifying face...</p>}</div>}
        </Card>
      )}
      {step === 2 && (
        <Card padding="lg">
          {!otp ? <Button onClick={() => otpMutation.mutate()} isLoading={otpMutation.isPending}>Send one-time code</Button> : (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">Code sent to <strong>{otp.maskedEmail}</strong></p>
              <label className="block text-sm font-medium" htmlFor="otp-code">One-time code</label>
              <input id="otp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} onPaste={(event) => { event.preventDefault(); const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); setCode(pasted); }} className="w-full rounded-md border border-slate-300 px-4 py-3 font-mono text-xl tracking-[0.5em]" />
              <p className="text-sm text-slate-500" aria-live="polite">Expires in {countdown(otp.expiresAt, tick)} · {otp.attemptsRemaining} attempts available</p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => verifyOtpMutation.mutate()} disabled={code.length !== 6} isLoading={verifyOtpMutation.isPending}>Verify code</Button>
                <Button variant="secondary" onClick={() => otpMutation.mutate()} disabled={!resendReady} isLoading={otpMutation.isPending}>{resendReady ? 'Resend code' : `Resend in ${Math.max(0, Math.ceil((new Date(otp.resendAvailableAt).getTime() - tick) / 1000))}s`}</Button>
              </div>
            </div>
          )}
        </Card>
      )}
      {step === 3 && (
        <Card padding="lg"><div role="status" aria-live="polite"><h2 className="text-xl font-bold text-accent-800">Authentication complete</h2><p className="mt-2 text-sm text-slate-600">Your authorization grant is valid until {grantExpiresAt ? new Date(grantExpiresAt).toLocaleString() : 'expiry'}.</p><p className="mt-3 text-sm font-medium text-slate-700">Voting is not available yet. Completing this authentication does not allow you to cast a vote.</p></div></Card>
      )}
    </div>
  );
}
