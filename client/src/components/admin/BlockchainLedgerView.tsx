import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import type { BlockchainView } from '@/services/voting';

const checkLabels: Array<{ key: keyof Extract<BlockchainView, { configured: true }>['checks']; label: string }> = [
  { key: 'databaseElectionClosed', label: 'Database election is closed' },
  { key: 'electionClosed', label: 'Election closed on-chain' },
  { key: 'ballotCounts', label: 'Database and chain ballot counts match' },
  { key: 'sequentialIndexes', label: 'Ballot indexes are sequential' },
  { key: 'ciphertextBytes', label: 'On-chain ciphertext bytes match the database' },
  { key: 'ballotHashes', label: 'Ciphertext hashes match' },
  { key: 'nullifiers', label: 'Nullifiers match' },
  { key: 'linkedHashes', label: 'Linked chain heads are valid' },
  { key: 'finalChainHead', label: 'Final chain head matches' },
  { key: 'tallyHash', label: 'Tally hash matches' },
];

export function BlockchainLedgerView({
  data,
  isLoading,
  isError,
}: {
  data: BlockchainView | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  if (isLoading) {
    return <Card padding="lg"><p className="text-sm text-slate-500">Loading blockchain ledger...</p></Card>;
  }
  if (isError || !data) {
    return <Alert variant="error">Unable to load blockchain ledger integrity.</Alert>;
  }
  if (!data.configured) {
    return <Alert variant="warning" title="Blockchain is not configured">{data.message}</Alert>;
  }

  const verified = data.status === 'VERIFIED';
  return (
    <Card padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Blockchain ledger integrity</h2>
          <p className="mt-1 text-sm text-slate-600">
            {data.databaseBallotCount} database ballots · {data.onChainBallotCount} on-chain ballots
          </p>
        </div>
        <Badge variant={verified ? 'success' : 'danger'}>{data.status}</Badge>
      </div>
      {!verified && (
        <Alert variant="error" title="Integrity check failed">
          One or more database ballots or chain records do not match. Do not rely on this tally until investigated.
        </Alert>
      )}
      <ul className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
        {checkLabels.map(({ key, label }) => (
          <li key={key} className={data.checks[key] ? 'text-emerald-700' : 'text-red-700'}>
            <span aria-hidden="true">{data.checks[key] ? '✓' : '✗'}</span> {label}
          </li>
        ))}
      </ul>
      <div className="mt-5 space-y-3 text-xs">
        <p><span className="font-semibold text-slate-700">Final chain head:</span> <code className="break-all">{data.chainHead}</code></p>
        <p><span className="font-semibold text-slate-700">Tally hash:</span> <code className="break-all">{data.tallyHash}</code></p>
      </div>
      <h3 className="mt-6 text-sm font-semibold text-slate-900">Linked ballot blocks</h3>
      {data.blocks.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No ballot events are anchored yet.</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {data.blocks.map((block) => (
            <li key={`${block.transactionHash}:${block.index}`} className="rounded-md border border-slate-200 p-4">
              <p className="font-medium text-slate-900">Ballot {block.index + 1} · block {block.blockNumber}</p>
              <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <div><dt className="font-semibold text-slate-600">Ballot hash</dt><dd className="break-all"><code>{block.ballotHash}</code></dd></div>
                <div><dt className="font-semibold text-slate-600">Transaction</dt><dd className="break-all"><code>{block.transactionHash}</code></dd></div>
                <div><dt className="font-semibold text-slate-600">Previous chain head</dt><dd className="break-all"><code>{block.previousChainHead}</code></dd></div>
                <div><dt className="font-semibold text-slate-600">Chain head</dt><dd className="break-all"><code>{block.chainHead}</code></dd></div>
                <div><dt className="font-semibold text-slate-600">Block hash</dt><dd className="break-all"><code>{block.blockHash}</code></dd></div>
                <div><dt className="font-semibold text-slate-600">Parent hash</dt><dd className="break-all"><code>{block.parentHash}</code></dd></div>
                <div><dt className="font-semibold text-slate-600">Block time</dt><dd>{new Date(block.timestamp * 1000).toLocaleString()}</dd></div>
              </dl>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
