import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { votingApi } from '@/services/voting';

export default function VerifyReceipt() {
  useDocumentTitle('Verify a Receipt');
  const { ballotReference: routeReference } = useParams();
  const [reference, setReference] = useState(routeReference ?? '');
  const [submittedReference, setSubmittedReference] = useState(routeReference ?? '');
  const verification = useQuery({
    queryKey: ['public-receipt-verification', submittedReference],
    queryFn: () => votingApi.verifyReceipt(submittedReference),
    enabled: Boolean(submittedReference),
    retry: false,
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedReference(reference.trim());
  }

  const result = verification.data;
  const recorded = Boolean(result?.checks.databaseBallot);
  const anchored = result?.checks.chainEvent === 'MATCH' &&
    result.checks.ciphertextMatches === true &&
    result.checks.ballotHashMatches === true;
  const finalized = result?.status === 'FINALIZED';

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Verify a receipt</h1>
        <p className="mt-2 text-sm text-slate-600">Enter the 64-character ballot reference from your device-held receipt.</p>
      </div>
      <Card padding="lg" className="space-y-5">
        <form className="space-y-4" onSubmit={submit}>
          <Input
            id="receipt-reference"
            label="Ballot reference"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" isLoading={verification.isFetching} disabled={!reference.trim()}>
            Verify receipt
          </Button>
        </form>

        {verification.isError && <Alert variant="error">No matching receipt was found, or verification is unavailable. Check the reference and try again.</Alert>}
        {result && (
          <div className="space-y-5" aria-live="polite">
            {result.status === 'MISMATCH' && (
              <Alert variant="error">A chain or database integrity check does not match. Do not treat this receipt as verified.</Alert>
            )}
            {result.checks.chainEvent === 'UNAVAILABLE' && (
              <Alert variant="warning">The chain is currently unavailable. The displayed status is based on the recorded database state only.</Alert>
            )}
            <ol aria-label="Receipt verification timeline" className="space-y-4">
              {[
                { label: 'Recorded', complete: recorded, icon: recorded ? '✓' : '○' },
                { label: 'Anchored on blockchain', complete: anchored, icon: anchored ? '✓' : result.status === 'PENDING_ANCHOR' ? '…' : '○' },
                { label: 'Election finalized', complete: finalized, icon: finalized ? '✓' : '○' },
              ].map((step) => (
                <li key={step.label} className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 font-bold">{step.icon}</span>
                  <span className="font-medium text-slate-800">{step.label}</span>
                  <span className="text-sm text-slate-500">{step.complete ? 'Verified' : 'Not yet verified'}</span>
                </li>
              ))}
            </ol>
            <p className="break-all text-sm text-slate-600">Current status: <strong>{result.status}</strong></p>
            {result.chain && (
              <dl className="grid gap-2 text-xs text-slate-600">
                <div><dt className="inline font-semibold">Chain: </dt><dd className="inline">{result.chain.chainId}</dd></div>
                <div><dt className="inline font-semibold">Transaction: </dt><dd className="inline break-all">{result.chain.txHash}</dd></div>
                <div><dt className="inline font-semibold">Block: </dt><dd className="inline">{result.chain.blockNumber} ({result.chain.blockHash})</dd></div>
                <div><dt className="inline font-semibold">Parent block: </dt><dd className="inline break-all">{result.chain.parentHash}</dd></div>
              </dl>
            )}
          </div>
        )}
      </Card>
      <p className="text-sm text-slate-600">
        A receipt proves that an encrypted ballot with this reference was recorded and, when indicated, anchored. It does not prove what the ballot contains or reveal how anyone voted.
      </p>
    </div>
  );
}
