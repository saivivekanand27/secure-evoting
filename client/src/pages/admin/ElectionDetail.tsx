import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { ImageUpload } from '@/components/ui/ImageUpload';
import { Modal } from '@/components/ui/Modal';
import { Tabs } from '@/components/ui/Tabs';
import { Input } from '@/components/ui/Input';
import { SearchInput, StatusBadge, Textarea } from '@/components/ui/Phase2Controls';
import { useToast } from '@/components/providers/ToastProvider';
import { phase2Api, type Candidate, type Voter } from '@/services/phase2';
import { votingApi } from '@/services/voting';
import { BlockchainLedgerView } from '@/components/admin/BlockchainLedgerView';

export default function ElectionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const electionQuery = useQuery({ queryKey: ['admin-election', id], queryFn: () => phase2Api.elections.get(id!), enabled: Boolean(id) });
  const candidatesQuery = useQuery({ queryKey: ['candidates', id], queryFn: () => phase2Api.candidates.list(id!), enabled: Boolean(id) });
  const eligibleQuery = useQuery({ queryKey: ['eligible', id], queryFn: () => phase2Api.eligibility.list(id!, { page: 1, pageSize: 100 }), enabled: Boolean(id) });
  const activityQuery = useQuery({ queryKey: ['election-audit', id], queryFn: () => phase2Api.audit({ electionId: id, page: 1, pageSize: 100 }), enabled: Boolean(id) });
  const votingStatsQuery = useQuery({ queryKey: ['voting-stats', id], queryFn: () => votingApi.adminStats(id!), enabled: Boolean(id) });
  const tallyQuery = useQuery({ queryKey: ['election-tally', id], queryFn: () => votingApi.getTally(id!), enabled: Boolean(id) });
  const blockchainQuery = useQuery({ queryKey: ['election-blockchain', id], queryFn: () => votingApi.blockchain(id!), enabled: Boolean(id) });
  const resultsStatusQuery = useQuery({ queryKey: ['election-results-status', id], queryFn: () => votingApi.resultStatus(id!), enabled: Boolean(id) });
  const [candidateModal, setCandidateModal] = useState(false);
  const [candidateName, setCandidateName] = useState('');
  const [candidateParty, setCandidateParty] = useState('');
  const [candidatePosition, setCandidatePosition] = useState('');
  const [candidateBio, setCandidateBio] = useState('');
  const [editCandidate, setEditCandidate] = useState<Candidate | null>(null);
  const [editName, setEditName] = useState('');
  const [editParty, setEditParty] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editBio, setEditBio] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void; destructive?: boolean } | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-election', id] });
    queryClient.invalidateQueries({ queryKey: ['candidates', id] });
    queryClient.invalidateQueries({ queryKey: ['eligible', id] });
    queryClient.invalidateQueries({ queryKey: ['election-audit', id] });
    queryClient.invalidateQueries({ queryKey: ['election-blockchain', id] });
    queryClient.invalidateQueries({ queryKey: ['election-results-status', id] });
  };
  const transition = useMutation({ mutationFn: (action: 'publish' | 'unpublish' | 'open-now' | 'close') => phase2Api.elections.transition(id!, action), onSuccess: () => { refresh(); toast('Election state updated', 'success'); setConfirm(null); }, onError: (error: unknown) => toast((error as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'Transition failed', 'error') });
  const addCandidate = useMutation({ mutationFn: () => phase2Api.candidates.create(id!, { name: candidateName, party: candidateParty || undefined, position: candidatePosition || undefined, bio: candidateBio || undefined }), onSuccess: () => { setCandidateModal(false); setCandidateName(''); setCandidateParty(''); setCandidatePosition(''); setCandidateBio(''); refresh(); toast('Candidate added', 'success'); } });
  const reorder = useMutation({ mutationFn: (ids: string[]) => phase2Api.candidates.reorder(id!, ids), onSuccess: () => { refresh(); toast('Candidate order updated', 'success'); } });
  const editMutation = useMutation({ mutationFn: () => phase2Api.candidates.update(id!, editCandidate!.id, { name: editName, party: editParty || undefined, position: editPosition || undefined, bio: editBio || undefined }), onSuccess: () => { setEditCandidate(null); refresh(); toast('Candidate updated', 'success'); } });
  const addAll = useMutation({ mutationFn: () => phase2Api.eligibility.addAll(id!), onSuccess: (result) => { refresh(); toast(`${result.added} voter${result.added === 1 ? '' : 's'} added`, 'success'); } });
  const tallyMutation = useMutation({
    mutationFn: () => votingApi.tally(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['election-tally', id] });
      queryClient.invalidateQueries({ queryKey: ['voting-stats', id] });
      queryClient.invalidateQueries({ queryKey: ['election-blockchain', id] });
      queryClient.invalidateQueries({ queryKey: ['election-results-status', id] });
      toast('Election tally completed', 'success');
    },
  });
  const [confirmPublish, setConfirmPublish] = useState(false);
  const publishResultsMutation = useMutation({
    mutationFn: () => votingApi.publishResults(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['election-results-status', id] });
      toast('Verified election results published', 'success');
      setConfirmPublish(false);
    },
    onError: (error: unknown) => toast((error as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'Results could not be published', 'error'),
  });

  if (electionQuery.isLoading) return <div className="py-12 text-sm text-slate-500">Loading election...</div>;
  if (electionQuery.isError || !electionQuery.data) return <Alert variant="error">Failed to load election</Alert>;
  const election = electionQuery.data;
  const candidates = candidatesQuery.data ?? [];
  const eligible = eligibleQuery.data?.items ?? [];
  const canMutate = election.effectiveStatus === 'DRAFT';

  const moveCandidate = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= candidates.length) return;
    const ids = candidates.map((item) => item.id);
    const current = ids[index];
    const other = ids[target];
    if (current === undefined || other === undefined) return;
    ids[index] = other;
    ids[target] = current;
    reorder.mutate(ids);
  };

  const candidateRows = candidates.map((candidate, index) => (
    <div key={candidate.id} className="flex flex-col gap-3 rounded-md border border-slate-200 p-4 sm:flex-row sm:items-center">
      {candidate.photoKey ? <img src={`/api/candidates/${candidate.id}/photo?v=${candidate.photoKey}`} alt="" className="h-16 w-16 rounded-md object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-md bg-slate-100 text-slate-400">No photo</div>}
      <div className="min-w-0 flex-1"><p className="font-semibold text-slate-900">{candidate.name}</p><p className="text-sm text-slate-500">{candidate.party ?? 'Independent'}{candidate.position ? ` · ${candidate.position}` : ''}</p></div>
      {canMutate && <div className="flex flex-wrap items-end gap-2"><ImageUpload previewUrl={candidate.photoKey ? `/api/candidates/${candidate.id}/photo?v=${candidate.photoKey}` : undefined} onFile={(file) => { void phase2Api.candidates.uploadPhoto(id!, candidate.id, file).then(() => { refresh(); toast('Candidate photo updated', 'success'); }); }} /><Button variant="secondary" size="sm" onClick={() => { setEditCandidate(candidate); setEditName(candidate.name); setEditParty(candidate.party ?? ''); setEditPosition(candidate.position ?? ''); setEditBio(candidate.bio ?? ''); }}>Edit</Button><Button variant="secondary" size="sm" disabled={index === 0} onClick={() => moveCandidate(index, -1)} aria-label={`Move ${candidate.name} up`}>Up</Button><Button variant="secondary" size="sm" disabled={index === candidates.length - 1} onClick={() => moveCandidate(index, 1)} aria-label={`Move ${candidate.name} down`}>Down</Button><Button variant="danger" size="sm" onClick={() => setConfirm({ title: 'Delete candidate', description: `Delete ${candidate.name}?`, destructive: true, action: () => { void phase2Api.candidates.remove(id!, candidate.id).then(() => { refresh(); setConfirm(null); toast('Candidate deleted', 'success'); }); } })}>Delete</Button></div>}
    </div>
  ));
  const resultStatus = resultsStatusQuery.data;
  const resultStepKeys = ['closed', 'finalized', 'tallied', 'verified'];
  const resultsContent = (
    <Card padding="lg" className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Verified results publication</h2>
        <p className="mt-1 text-sm text-slate-600">Publishing requires a closed election, finalized chain, complete tally, and fresh successful integrity verification.</p>
      </div>
      {resultsStatusQuery.isLoading && <p className="text-sm text-slate-500">Checking publication requirements...</p>}
      {resultsStatusQuery.isError && <Alert variant="error">Unable to load publication status.</Alert>}
      {resultStatus && (
        <>
          <ol className="space-y-2" aria-label="Results publication steps">
            {[
              ...resultStepKeys.map((key) => ({
                key,
                label: key[0]?.toUpperCase() + key.slice(1),
                passed: resultStatus.conditions.find((condition) => condition.key === key)?.passed ?? false,
              })),
              { key: 'published', label: 'Published', passed: resultStatus.published },
            ].map((step) => (
              <li key={step.key} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true">{step.passed ? '✓' : '○'}</span>
                <span>{step.label}</span>
                <span className="text-slate-500">{step.passed ? 'Complete' : 'Pending'}</span>
              </li>
            ))}
          </ol>
          {!resultStatus.ready && resultStatus.unmetConditions.length > 0 && (
            <Alert variant="warning">
              <span>Cannot publish yet:</span>
              <ul className="mt-1 list-disc pl-5">{resultStatus.unmetConditions.map((reason) => <li key={reason}>{reason}</li>)}</ul>
            </Alert>
          )}
          {resultStatus.publication && (
            <div className="space-y-1 text-sm text-slate-600">
              <p>Published at {new Date(resultStatus.publication.publishedAt).toLocaleString()}</p>
              <p className="break-all">Finalization transaction: <code>{resultStatus.publication.finalizationTxHash}</code></p>
            </div>
          )}
          <Button
            disabled={!resultStatus.ready || resultStatus.published}
            isLoading={publishResultsMutation.isPending}
            onClick={() => setConfirmPublish(true)}
          >
            Publish results
          </Button>
          {publishResultsMutation.isError && <Alert variant="error">Publication failed. Refresh the checklist and try again.</Alert>}
        </>
      )}
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-3"><h1 className="text-2xl font-bold text-slate-900">{election.title}</h1><StatusBadge status={election.effectiveStatus} /></div><p className="mt-1 text-sm text-slate-500">{election.description || 'No description'}</p></div>{canMutate && <Button variant="secondary" onClick={() => navigate(`/admin/elections/${id}/edit`)}>Edit Election</Button>}</div>
      <Tabs tabs={[
        { id: 'overview', label: 'Overview', content: <Card padding="lg"><div className="grid gap-5 md:grid-cols-2"><div><p className="text-xs uppercase text-slate-400">Start</p><p className="mt-1 text-sm font-medium text-slate-800">{new Date(election.startTime).toLocaleString()} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p></div><div><p className="text-xs uppercase text-slate-400">End</p><p className="mt-1 text-sm font-medium text-slate-800">{new Date(election.endTime).toLocaleString()} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p></div></div><div className="mt-6"><h2 className="text-sm font-semibold text-slate-900">Publish readiness</h2><ul className="mt-3 space-y-2 text-sm"><li>{candidates.length >= 2 && candidates.length <= 20 ? '✓' : '•'} Candidate count: {candidates.length} (requires 2-20)</li><li>{eligible.length >= 1 ? '✓' : '•'} Eligible voters: {eligible.length} (requires at least 1)</li><li>✓ Start and end times are valid</li></ul></div><div className="mt-6 flex flex-wrap gap-3">{election.status === 'DRAFT' && <Button onClick={() => setConfirm({ title: 'Publish election', description: 'Publishing locks election details and eligibility in SCHEDULED/ACTIVE states.', action: () => transition.mutate('publish') })}>Publish</Button>}<Button variant="secondary" onClick={() => setConfirm({ title: 'Unpublish election', description: 'This returns the election to DRAFT while scheduled.', action: () => transition.mutate('unpublish') })} disabled={election.status !== 'PUBLISHED' || election.effectiveStatus !== 'SCHEDULED'}>Unpublish</Button><Button variant="secondary" onClick={() => setConfirm({ title: 'Open election now', description: 'The start time will be changed to the current server time.', action: () => transition.mutate('open-now') })} disabled={election.effectiveStatus !== 'SCHEDULED'}>Open now</Button><Button variant="danger" onClick={() => setConfirm({ title: 'Close election', description: 'Closing is irreversible.', destructive: true, action: () => transition.mutate('close') })} disabled={!['SCHEDULED','ACTIVE'].includes(election.effectiveStatus)}>Close</Button></div></Card> },
        { id: 'candidates', label: 'Candidates', content: <Card padding="lg"><div className="mb-4 flex justify-end">{canMutate && <Button onClick={() => setCandidateModal(true)}>Add Candidate</Button>}</div><div className="space-y-3">{candidateRows.length ? candidateRows : <p className="py-8 text-center text-sm text-slate-500">No candidates yet.</p>}</div></Card> },
        { id: 'eligible', label: 'Eligible Voters', content: <Card padding="lg"><div className="mb-4 flex flex-col gap-3 sm:flex-row sm:justify-between"><SearchInput aria-label="Search eligible voters" placeholder="Search eligible voters" /><div className="flex gap-2">{canMutate && <Button onClick={() => addAll.mutate()} isLoading={addAll.isPending}>Add all active</Button>}</div></div><DataTable<Voter> columns={[{ key: 'name', header: 'Voter', render: (item) => item.fullName },{ key: 'id', header: 'Voter ID', render: (item) => item.voterId },{ key: 'status', header: 'Status', render: (item) => item.status },{ key: 'credential', header: 'Credential issued', render: (item) => item.credentialIssued ? 'Yes' : 'No' }]} items={eligible} emptyMessage="No eligible voters assigned." /></Card> },
        { id: 'voting', label: 'Voting', content: <Card padding="lg"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div><p className="text-xs uppercase text-slate-400">Eligible</p><p className="mt-1 text-xl font-semibold">{votingStatsQuery.data?.eligible ?? '-'}</p></div><div><p className="text-xs uppercase text-slate-400">Credentials issued</p><p className="mt-1 text-xl font-semibold">{votingStatsQuery.data?.credentialsIssued ?? '-'}</p></div><div><p className="text-xs uppercase text-slate-400">Ballots recorded</p><p className="mt-1 text-xl font-semibold">{votingStatsQuery.data?.ballotsRecorded ?? '-'}</p></div><div><p className="text-xs uppercase text-slate-400">Duplicate attempts</p><p className="mt-1 text-xl font-semibold">{votingStatsQuery.data?.duplicateBallotAttempts ?? '-'}</p></div></div><div className="mt-5 grid gap-4 md:grid-cols-2"><div><p className="text-xs uppercase text-slate-400">Signing fingerprint</p><code className="mt-1 block break-all text-xs">{votingStatsQuery.data?.keyFingerprints?.signing ?? 'Not generated'}</code></div><div><p className="text-xs uppercase text-slate-400">Encryption fingerprint</p><code className="mt-1 block break-all text-xs">{votingStatsQuery.data?.keyFingerprints?.encryption ?? 'Not generated'}</code></div></div><div className="mt-6 flex flex-wrap items-center gap-3"><Button disabled={election.effectiveStatus !== 'CLOSED'} isLoading={tallyMutation.isPending} onClick={() => setConfirm({ title: 'Tally election', description: 'Tallying decrypts ballots after closure and stores aggregate results only.', action: () => tallyMutation.mutate() })}>Tally election</Button><span className="text-sm text-slate-500">{votingStatsQuery.data?.tallyStatus ?? 'Unknown'}</span></div>{tallyQuery.data && <div className="mt-6"><p className="text-sm font-semibold text-slate-900">Minimal tally</p><dl className="mt-3 grid gap-2 text-sm">{Object.entries(tallyQuery.data.results).map(([candidateId, count]) => <div key={candidateId} className="flex justify-between border-b py-2"><dt>{candidates.find((candidate) => candidate.id === candidateId)?.name ?? candidateId}</dt><dd>{count}</dd></div>)}</dl><p className="mt-3 text-sm text-slate-600">Invalid ballots: {tallyQuery.data.invalidCount}</p><p className="mt-1 text-xs text-slate-500 break-all">Ballot set hash: {tallyQuery.data.ballotSetHash}</p></div>}</Card> },
        { id: 'blockchain', label: 'Blockchain', content: <BlockchainLedgerView data={blockchainQuery.data} isLoading={blockchainQuery.isLoading} isError={blockchainQuery.isError} /> },
        { id: 'results', label: 'Results', content: resultsContent },
        { id: 'activity', label: 'Activity', content: <Card padding="lg"><DataTable columns={[{ key: 'time', header: 'Time', render: (item: { createdAt: string }) => new Date(item.createdAt).toLocaleString() },{ key: 'action', header: 'Action', render: (item: { action: string }) => item.action },{ key: 'admin', header: 'Admin', render: (item: { admin: { fullName: string } }) => item.admin.fullName }]} items={activityQuery.data?.items ?? []} loading={activityQuery.isLoading} emptyMessage="No activity yet." /></Card> },
      ]} />
      <Modal isOpen={candidateModal} onClose={() => setCandidateModal(false)} title="Add Candidate" footer={<div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setCandidateModal(false)}>Cancel</Button><Button onClick={() => addCandidate.mutate()} isLoading={addCandidate.isPending} disabled={!candidateName.trim()}>Add candidate</Button></div>}><div className="space-y-4"><Input label="Name" value={candidateName} onChange={(event) => setCandidateName(event.target.value)} /><Input label="Party" value={candidateParty} onChange={(event) => setCandidateParty(event.target.value)} /><Input label="Position" value={candidatePosition} onChange={(event) => setCandidatePosition(event.target.value)} /><Textarea aria-label="Biography" value={candidateBio} onChange={(event) => setCandidateBio(event.target.value)} rows={3} /></div></Modal>
      <Modal isOpen={Boolean(editCandidate)} onClose={() => setEditCandidate(null)} title="Edit Candidate" footer={<div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setEditCandidate(null)}>Cancel</Button><Button onClick={() => editMutation.mutate()} isLoading={editMutation.isPending} disabled={!editName.trim()}>Save candidate</Button></div>}><div className="space-y-4"><Input label="Name" value={editName} onChange={(event) => setEditName(event.target.value)} /><Input label="Party" value={editParty} onChange={(event) => setEditParty(event.target.value)} /><Input label="Position" value={editPosition} onChange={(event) => setEditPosition(event.target.value)} /><Textarea aria-label="Biography" value={editBio} onChange={(event) => setEditBio(event.target.value)} rows={3} /></div></Modal>
      {confirm && <ConfirmDialog isOpen onClose={() => setConfirm(null)} title={confirm.title} description={confirm.description} destructive={confirm.destructive} loading={transition.isPending} confirmLabel={confirm.destructive ? 'Delete' : 'Confirm'} onConfirm={confirm.action} />}
      {confirmPublish && <ConfirmDialog isOpen onClose={() => setConfirmPublish(false)} title="Publish verified results" description="This publishes aggregate election results to eligible voters. Once published, the record cannot be changed." loading={publishResultsMutation.isPending} confirmLabel="Publish results" onConfirm={() => publishResultsMutation.mutate()} />}
    </div>
  );
}
