import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Phase2Controls';
import { phase2Api } from '@/services/phase2';
import { Button } from '@/components/ui/Button';
import { votingApi } from '@/services/voting';

export default function ElectionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['voter-election', id], queryFn: () => phase2Api.voterElections.get(id!), enabled: Boolean(id) });
  const ballotInfoQuery = useQuery({
    queryKey: ['ballot-info', id],
    queryFn: () => votingApi.ballotInfo(id!),
    enabled: Boolean(id),
  });
  if (query.isLoading) return <div className="py-12 text-sm text-slate-500">Loading election...</div>;
  if (query.isError || !query.data) return <Alert variant="error">Election not found or unavailable</Alert>;
  const election = query.data;

  const ballotInfo = ballotInfoQuery.data;
  const voteStatus =
    ballotInfo?.effectiveStatus === 'ACTIVE'
      ? ballotInfo.participationState === 'CREDENTIAL_ISSUED'
        ? 'Credential issued'
        : ballotInfo.grantValid
          ? 'Ready to vote'
          : 'Complete verification first'
      : ballotInfo?.effectiveStatus === 'CLOSED'
        ? 'Election closed'
        : 'Election is not active';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{election.title}</h1>
        <StatusBadge status={election.effectiveStatus} />
        {election.effectiveStatus === 'ACTIVE' && ballotInfo?.participationState !== 'CREDENTIAL_ISSUED' && (
          <Button
            onClick={() => navigate(`/voter/elections/${id}/vote`)}
            disabled={!ballotInfo?.grantValid}
          >
            Vote
          </Button>
        )}
        {election.resultsPublished && (
          <Button variant="secondary" onClick={() => navigate(`/voter/elections/${id}/results`)}>
            View published results
          </Button>
        )}
        <p className="text-sm text-slate-500" role="status" aria-live="polite">{voteStatus}</p>
      </div>
      <Card padding="lg"><p className="text-sm text-slate-600">{election.description || 'No description provided.'}</p><div className="mt-5 grid gap-4 sm:grid-cols-2"><div><p className="text-xs uppercase text-slate-400">Starts</p><p className="mt-1 text-sm font-medium">{new Date(election.startTime).toLocaleString()} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p></div><div><p className="text-xs uppercase text-slate-400">Ends</p><p className="mt-1 text-sm font-medium">{new Date(election.endTime).toLocaleString()} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p></div></div></Card>
      <section aria-labelledby="candidate-heading"><h2 id="candidate-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">Candidates</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{election.candidates.map((candidate) => <Card key={candidate.id} padding="lg"><div className="space-y-3">{candidate.photoKey ? <img src={`/api/candidates/${candidate.id}/photo?v=${candidate.photoKey}`} alt={`${candidate.name}`} className="h-40 w-full rounded-md object-cover" /> : <div className="flex h-40 items-center justify-center rounded-md bg-slate-100 text-sm text-slate-400">No photo</div>}<div><p className="font-semibold text-slate-900">{candidate.name}</p><p className="text-sm text-slate-500">{candidate.party ?? 'Independent'}{candidate.position ? ` · ${candidate.position}` : ''}</p>{candidate.bio && <p className="mt-2 text-sm text-slate-600">{candidate.bio}</p>}</div></div></Card>)}</div></section>
    </div>
  );
}
