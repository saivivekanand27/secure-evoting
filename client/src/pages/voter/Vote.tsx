import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { votingApi } from '@/services/voting';
import { saveDeviceReceipt, updateDeviceReceiptStatus } from '@/lib/receipts';

type Step = 'preconditions' | 'candidate' | 'review' | 'submitting' | 'confirmed';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => binary += String.fromCharCode(byte));
  return btoa(binary);
}

export default function Vote() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState<Step>('preconditions');
  const [candidateId, setCandidateId] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [ballotReference, setBallotReference] = useState('');
  const [deviceSubmittedAt, setDeviceSubmittedAt] = useState('');
  const [receiptStorageError, setReceiptStorageError] = useState('');
  const [copyError, setCopyError] = useState('');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const query = useQuery({ queryKey: ['ballot-info', id], queryFn: () => votingApi.ballotInfo(id) });
  const receiptQuery = useQuery({
    queryKey: ['receipt-verification', ballotReference],
    queryFn: () => votingApi.verifyReceipt(ballotReference),
    enabled: step === 'confirmed' && Boolean(ballotReference),
    refetchInterval: 10_000,
    retry: false,
  });
  useEffect(() => {
    if (user && receiptQuery.data && receiptQuery.data.status !== 'MISMATCH') {
      updateDeviceReceiptStatus(user.id, id, receiptQuery.data.status);
    }
  }, [id, receiptQuery.data, user]);
  const selectedCandidate = useMemo(
    () => query.data?.candidates.find((candidate) => candidate.id === candidateId),
    [candidateId, query.data],
  );

  if (query.isLoading) return <div className="py-12 text-sm text-slate-500">Loading voting preconditions...</div>;
  if (query.isError || !query.data) return <Alert variant="error">Voting is unavailable for this election.</Alert>;
  const info = query.data;
  const grantSeconds = info.grantExpiresAt
    ? Math.max(0, Math.floor((new Date(info.grantExpiresAt).getTime() - Date.now()) / 1000))
    : 0;

  async function submit() {
    if (!user || !selectedCandidate) return;
    setError('');
    setStep('submitting');
    try {
      const cryptoModule = await import('@/lib/votingCrypto');
      const credential = cryptoModule.resumeVotingCredential(user.id, id);
      let tokenBytes: Uint8Array;
      let signatureBytes: Uint8Array;
      if (credential) {
        tokenBytes = cryptoModule.bytesFromBase64(credential.token);
        signatureBytes = cryptoModule.bytesFromBase64(credential.signature);
      } else {
        if (!info.signingPublicKey) throw new Error('The election credential is unavailable.');
        setProgress('Preparing anonymous credential');
        const created = await cryptoModule.createBlindCredential(info.signingPublicKey);
        setProgress('Requesting authorization');
        const authorized = await votingApi.authorize(id, created.blindedMessage);
        setProgress('Verifying anonymous credential');
        signatureBytes = await cryptoModule.finalizeBlindCredential(created.state, authorized.blindSignature);
        tokenBytes = created.state.token;
        cryptoModule.storeVotingCredential(user.id, id, tokenBytes, signatureBytes);
      }

      const minDelay = Number(import.meta.env.VITE_ANONYMITY_DELAY_MIN_MS ?? 2000);
      const maxDelay = Number(import.meta.env.VITE_ANONYMITY_DELAY_MAX_MS ?? 4000);
      if (maxDelay > 0) {
        const delay = minDelay === maxDelay
          ? minDelay
          : minDelay + Math.floor(Math.random() * (maxDelay - minDelay + 1));
        setProgress('Waiting briefly before submitting anonymously');
        await new Promise((resolve) => window.setTimeout(resolve, delay));
      }

      setProgress('Submitting ballot anonymously');
      const cast = await votingApi.castAnonymous({
        electionId: id,
        token: toBase64(tokenBytes),
        signature: toBase64(signatureBytes),
        candidateId: selectedCandidate.id,
      });
      if (cast.success) {
        const submittedAt = new Date().toISOString();
        setBallotReference(cast.data.ballotReference);
        setDeviceSubmittedAt(submittedAt);
        cryptoModule.removeVotingCredential(user.id, id);
        try {
          saveDeviceReceipt(user.id, {
            electionId: id,
            electionTitle: info.title,
            ballotReference: cast.data.ballotReference,
            deviceSubmittedAt: submittedAt,
            status: 'PENDING_ANCHOR',
          });
          setReceiptStorageError('');
        } catch {
          setReceiptStorageError('This browser could not save the receipt automatically. Download or print it now; the server cannot recover it for you.');
        }
        setStep('confirmed');
        return;
      }
      if (cast.error.code === 'ALREADY_CAST') {
        const details = cast.error.details as { ballotReference?: string } | undefined;
        if (details?.ballotReference) {
          const submittedAt = new Date().toISOString();
          setBallotReference(details.ballotReference);
          setDeviceSubmittedAt(submittedAt);
          try {
            saveDeviceReceipt(user.id, {
              electionId: id,
              electionTitle: info.title,
              ballotReference: details.ballotReference,
              deviceSubmittedAt: submittedAt,
              status: 'PENDING_ANCHOR',
            });
          } catch {
            setReceiptStorageError('This browser could not save the receipt automatically. Download or print it now; the server cannot recover it for you.');
          }
        }
        cryptoModule.removeVotingCredential(user.id, id);
        setError('This ballot was already recorded.');
        setStep('confirmed');
        return;
      }
      throw new Error(cast.error.message || 'Ballot submission failed.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Ballot submission failed.');
      setStep('review');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cast your vote</h1>
        <p className="mt-1 text-sm text-slate-500">One anonymous ballot. This choice cannot be changed after submission.</p>
      </div>
      {error && <Alert variant="error">{error}</Alert>}

      {step === 'preconditions' && (
        <Card padding="lg" className="space-y-4">
          <h2 className="font-semibold text-slate-900">Before you vote</h2>
          {info.effectiveStatus !== 'ACTIVE' && <Alert variant="warning">This election is not currently active.</Alert>}
          {!info.grantValid && (
            <Alert variant="warning">
              Complete verification first. <button className="font-semibold underline" onClick={() => navigate('/voter/authentication')}>Open authentication</button>
            </Alert>
          )}
          {info.grantValid && <p className="text-sm text-slate-600">Your authentication grant is valid for approximately {grantSeconds} seconds.</p>}
          {info.participationState === 'CREDENTIAL_ISSUED' && <p className="text-sm text-slate-700">Credential issued. The browser can resume an unpublished credential.</p>}
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => setStep('candidate')}
              disabled={!info.eligible || info.effectiveStatus !== 'ACTIVE' || (!info.grantValid && info.participationState !== 'CREDENTIAL_ISSUED')}
            >
              Continue
            </Button>
            <button className="text-sm font-semibold text-primary-700 underline" onClick={() => setPrivacyOpen(true)}>How your vote stays private</button>
          </div>
        </Card>
      )}

      {step === 'candidate' && (
        <Card padding="lg" className="space-y-4">
          <fieldset>
            <legend className="font-semibold text-slate-900">Choose one candidate</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {info.candidates.map((candidate) => (
                <label key={candidate.id} className={`rounded-md border p-4 ${candidateId === candidate.id ? 'border-primary-600 ring-2 ring-primary-100' : 'border-slate-200'}`}>
                  <input className="mr-3" type="radio" name="candidate" value={candidate.id} checked={candidateId === candidate.id} onChange={() => setCandidateId(candidate.id)} />
                  <span className="font-medium text-slate-900">{candidate.name}</span>
                  <span className="block text-sm text-slate-500">{candidate.party ?? 'Independent'}{candidate.position ? ` · ${candidate.position}` : ''}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setStep('preconditions')}>Back</Button>
            <Button disabled={!candidateId} onClick={() => setStep('review')}>Review vote</Button>
          </div>
        </Card>
      )}

      {step === 'review' && selectedCandidate && (
        <Card padding="lg" className="space-y-4">
          <h2 className="font-semibold text-slate-900">Review and confirm</h2>
          <p className="text-sm text-slate-600">Your choice: <strong>{selectedCandidate.name}</strong></p>
          <Alert variant="warning">A submitted vote cannot be changed or canceled.</Alert>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setStep('candidate')}>Change candidate</Button>
            <Button onClick={() => void submit()}>Submit anonymous ballot</Button>
          </div>
        </Card>
      )}

      {step === 'submitting' && (
        <Card padding="lg"><div role="status" aria-live="polite" className="text-sm text-slate-700">{progress || 'Preparing submission...'}</div></Card>
      )}

      {step === 'confirmed' && (
        <Card padding="lg" className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">{ballotReference ? 'Your ballot receipt' : 'Submission status'}</h2>
          {ballotReference && (
            <>
              <p className="text-sm font-medium text-slate-700">{info.title}</p>
              <p className="text-sm text-slate-600">Ballot reference (full ciphertext hash)</p>
              <code className="block break-all rounded bg-slate-100 p-3 text-xs">{ballotReference}</code>
              <p className="text-sm text-slate-600">Device submission time: {new Date(deviceSubmittedAt).toLocaleString()}</p>
              <p role="status" aria-live="polite" className="text-sm font-semibold text-slate-800">
                Status: {receiptQuery.data?.status ?? 'PENDING_ANCHOR'}
                {receiptQuery.isError && ' (live status temporarily unavailable)'}
              </p>
              <p className="text-sm font-medium text-amber-800">Save this receipt now. It is held on this device only; the server cannot recover it.</p>
              {receiptStorageError && <Alert variant="warning">{receiptStorageError}</Alert>}
              <div className="flex flex-wrap gap-2 print:hidden">
                <Button variant="secondary" size="sm" onClick={() => {
                  const file = new Blob([JSON.stringify({
                    ballotReference,
                    electionTitle: info.title,
                    deviceSubmittedAt,
                    status: receiptQuery.data?.status ?? 'PENDING_ANCHOR',
                  }, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(file);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `evote-receipt-${id}.json`;
                  link.click();
                  URL.revokeObjectURL(url);
                }}>Download receipt (JSON)</Button>
                <Button variant="secondary" size="sm" onClick={() => window.print()}>Print receipt</Button>
                <Button variant="secondary" size="sm" onClick={() => {
                  if (!navigator.clipboard) {
                    setCopyError('Clipboard access failed. Select and copy the reference above.');
                    return;
                  }
                  void navigator.clipboard.writeText(ballotReference)
                    .then(() => setCopyError(''))
                    .catch(() => setCopyError('Clipboard access failed. Select and copy the reference above.'));
                }}>Copy reference</Button>
              </div>
              {copyError && <p role="alert" className="text-sm text-red-700">{copyError}</p>}
            </>
          )}
          <Button variant="secondary" onClick={() => navigate('/voter/elections')}>Return to elections</Button>
        </Card>
      )}

      <Modal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} title="How your vote stays private">
        <div className="space-y-3 text-sm text-slate-600">
          <p>Your browser blinds a random credential, so the server signs it without seeing the final token.</p>
          <p>The server records authorization separately from your encrypted ballot. The ballot database has no voter reference.</p>
          <p>Network timing/IP correlation, browser malware, physical database row order, and key-custody access may still weaken anonymity. A trusted authority holds the master election key.</p>
        </div>
      </Modal>
    </div>
  );
}
