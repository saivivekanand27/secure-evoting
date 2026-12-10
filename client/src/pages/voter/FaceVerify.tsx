import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CameraCapture } from '@/components/face/CameraCapture';
import { ChallengeInstruction } from '@/components/face/ChallengeInstruction';
import { faceApi, type FaceChallenge } from '@/services/face';

const guidance: Record<string, string> = {
  NO_FACE: 'No face was detected. Improve lighting and keep one face visible.',
  MULTIPLE_FACES: 'Only one person may appear in the frame.',
  LOW_QUALITY: 'Too few clear face frames were usable. Improve lighting and keep your face centered and still.',
  NOT_MATCHED: 'The face did not match the enrolled profile.',
};

export default function FaceVerify() {
  const [challenge, setChallenge] = useState<FaceChallenge | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const queryClient = useQueryClient();
  const challengeMutation = useMutation({ mutationFn: () => faceApi.challenge('VERIFICATION'), onSuccess: (result) => { setChallenge(result); setError(''); }, onError: () => setError('Could not start verification') });
  const verifyMutation = useMutation({
    mutationFn: (frames: Blob[]) => faceApi.verify(challenge!.challengeId, frames),
    onSuccess: (result) => { setMessage(`Face verified until ${new Date(result.expiresAt).toLocaleString()}.`); setChallenge(null); queryClient.invalidateQueries({ queryKey: ['face-status'] }); },
    onError: (err: unknown) => {
      const body = (err as { response?: { data?: { error?: { details?: { reason?: string }; message?: string } } } }).response?.data?.error;
      const reason = body?.details?.reason;
      setError(reason ? guidance[reason] ?? body?.message ?? 'Verification failed' : body?.message ?? 'Verification failed');
      setChallenge(null);
    },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6"><div><h1 className="text-2xl font-bold text-slate-900">Verify Face</h1><p className="mt-1 text-sm text-slate-500">A successful verification is temporary and is not voting authorization.</p></div>    <Card padding="lg"><div className="space-y-5">{!challenge ? <Button onClick={() => challengeMutation.mutate()} isLoading={challengeMutation.isPending}>Start verification</Button> : <><ChallengeInstruction /><CameraCapture onCapture={(frames) => verifyMutation.mutate(frames)} disabled={verifyMutation.isPending} /></>}{verifyMutation.isPending && <p className="text-sm text-slate-500">Analyzing frames securely...</p>}</div></Card>{message && <Alert variant="success">{message}</Alert>}{error && <Alert variant="error">{error}</Alert>}</div>
  );
}
