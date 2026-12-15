import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { votingApi } from '@/services/voting';

export default function Results() {
  const { id = '' } = useParams();
  useDocumentTitle('Election Results');
  const query = useQuery({
    queryKey: ['published-election-results', id],
    queryFn: () => votingApi.voterResults(id),
    enabled: Boolean(id),
    retry: false,
  });

  if (query.isLoading) return <div className="flex justify-center py-16"><Spinner size="lg" label="Loading election results" /></div>;
  if (query.isError || !query.data) return <Alert variant="error">Published results are unavailable for this election.</Alert>;
  const results = query.data;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{results.title} — results</h1>
        <p className="mt-2 text-sm text-slate-600">Winner: <strong>{results.winner}</strong></p>
      </div>
      <Card padding="lg" className="space-y-5">
        <h2 className="font-semibold text-slate-900">Candidate results</h2>
        <div className="space-y-4" aria-label="Candidate result bars">
          {results.candidates.map((candidate) => (
            <div key={candidate.candidateId}>
              <div className="mb-1 flex justify-between gap-4 text-sm">
                <span className="font-medium">{candidate.name}</span>
                <span>{candidate.count} votes ({candidate.percentage.toFixed(1)}%)</span>
              </div>
              <div className="h-3 rounded bg-slate-200" role="presentation">
                <div className="h-3 rounded bg-primary-600" style={{ width: `${Math.min(100, Math.max(0, candidate.percentage))}%` }} />
              </div>
            </div>
          ))}
        </div>
        <table className="w-full border-collapse text-left text-sm">
          <caption className="mb-2 text-left font-semibold">Full results data</caption>
          <thead><tr className="border-b"><th scope="col" className="py-2">Candidate</th><th scope="col" className="py-2">Valid votes</th><th scope="col" className="py-2">Share</th></tr></thead>
          <tbody>
            {results.candidates.map((candidate) => (
              <tr key={candidate.candidateId} className="border-b">
                <th scope="row" className="py-2 font-medium">{candidate.name}</th>
                <td className="py-2">{candidate.count}</td>
                <td className="py-2">{candidate.percentage.toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card padding="lg" className="space-y-2 text-sm text-slate-700">
        <p>Total valid ballots: <strong>{results.totalValidBallots}</strong></p>
        <p>Turnout: <strong>{results.turnout.ballots} / {results.turnout.eligible} ({results.turnout.percentage.toFixed(1)}%)</strong></p>
        <p className="break-all">Finalized ballot-set hash: <code>{results.ballotSetHash}</code></p>
        <p className="break-all">Finalization transaction: <code>{results.finalizationTxHash}</code></p>
      </Card>
    </div>
  );
}
