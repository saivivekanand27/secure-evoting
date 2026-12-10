import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { securityApi } from '@/services/security';

type Tab = 'events' | 'blocks' | 'assessments';

export default function Security() {
  const [tab, setTab] = useState<Tab>('events');
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const [severity, setSeverity] = useState('');
  const [level, setLevel] = useState('');
  const [unblockId, setUnblockId] = useState<string | null>(null);
  const [unblockName, setUnblockName] = useState('');
  const [note, setNote] = useState('');
  const queryClient = useQueryClient();

  const eventsQuery = useQuery({ queryKey: ['security-events', page, type, severity], queryFn: () => securityApi.events({ page, pageSize: 20, type: type || undefined, severity: severity || undefined }), enabled: tab === 'events' });
  const blocksQuery = useQuery({ queryKey: ['security-blocks', page], queryFn: () => securityApi.blocks({ page, pageSize: 20 }), enabled: tab === 'blocks' });
  const assessmentsQuery = useQuery({ queryKey: ['risk-assessments', page, level], queryFn: () => securityApi.assessments({ page, pageSize: 20, level: level || undefined }), enabled: tab === 'assessments' });
  const unblockMutation = useMutation({
    mutationFn: () => securityApi.unblock(unblockId!, note),
    onSuccess: () => { setUnblockId(null); setNote(''); queryClient.invalidateQueries({ queryKey: ['security-blocks'] }); },
  });

  const eventData = eventsQuery.data;
  const blockData = blocksQuery.data;
  const assessmentData = assessmentsQuery.data;

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold text-slate-900">Security Monitoring</h1><p className="mt-1 text-sm text-slate-500">Authentication events, account blocks, and risk assessments.</p></div>
      <div className="flex flex-wrap gap-2" role="tablist">
        {(['events','blocks','assessments'] as Tab[]).map((item) => <button key={item} role="tab" aria-selected={tab === item} onClick={() => { setTab(item); setPage(1); }} className={`rounded-md border px-4 py-2 text-sm ${tab === item ? 'border-primary-500 bg-primary-50 text-primary-800' : 'border-slate-200 text-slate-600'}`}>{item.charAt(0).toUpperCase() + item.slice(1)}</button>)}
      </div>
      {tab === 'events' && (
        <Card padding="lg">
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <input aria-label="Event type" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }} placeholder="Event type" className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <select aria-label="Severity" value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1); }} className="rounded-md border border-slate-300 px-3 py-2 text-sm"><option value="">All severities</option><option>INFO</option><option>WARNING</option><option>CRITICAL</option></select>
          </div>
          <DataTable<Record<string, unknown>> columns={[
            { key: 'time', header: 'Time', render: (item) => new Date(String(item.createdAt)).toLocaleString() },
            { key: 'type', header: 'Event', render: (item) => <span className="font-medium">{String(item.type)}</span> },
            { key: 'severity', header: 'Severity', render: (item) => <span>{String(item.severity)}</span> },
            { key: 'voter', header: 'Voter', render: (item) => { const voter = item.voter as { voterId?: string } | undefined; return voter?.voterId ?? 'N/A'; } },
          ]} items={(eventData?.items ?? []) as Array<Record<string, unknown>>} loading={eventsQuery.isLoading} error={eventsQuery.isError ? 'Failed to load events' : undefined} />
          {eventData && <div className="mt-4"><Pagination page={eventData.pagination.page} totalPages={eventData.pagination.totalPages} onPageChange={setPage} /></div>}
        </Card>
      )}
      {tab === 'blocks' && (
        <Card padding="lg">
          <DataTable<Record<string, unknown>> columns={[
            { key: 'voter', header: 'Voter', render: (item) => { const voter = item.voter as { voterId?: string; fullName?: string } | undefined; return <div><p className="font-medium">{voter?.fullName}</p><p className="text-xs text-slate-500">{voter?.voterId}</p></div>; } },
            { key: 'until', header: 'Blocked Until', render: (item) => new Date(String(item.blockedUntil)).toLocaleString() },
            { key: 'status', header: 'Status', render: (item) => item.active ? 'Active' : 'Historical' },
            { key: 'action', header: 'Action', render: (item) => item.active ? <Button size="sm" variant="secondary" onClick={() => { const voter = item.voter as { id: string; fullName: string }; setUnblockId(voter.id); setUnblockName(voter.fullName); }}>Unblock</Button> : '—' },
          ]} items={(blockData?.items ?? []) as Array<Record<string, unknown>>} loading={blocksQuery.isLoading} error={blocksQuery.isError ? 'Failed to load blocks' : undefined} />
          {blockData && <div className="mt-4"><Pagination page={blockData.pagination.page} totalPages={blockData.pagination.totalPages} onPageChange={setPage} /></div>}
        </Card>
      )}
      {tab === 'assessments' && (
        <Card padding="lg">
          <select aria-label="Risk level" value={level} onChange={(event) => { setLevel(event.target.value); setPage(1); }} className="mb-4 rounded-md border border-slate-300 px-3 py-2 text-sm"><option value="">All levels</option><option>LOW</option><option>MEDIUM</option><option>HIGH</option></select>
          <DataTable<Record<string, unknown>> columns={[
            { key: 'time', header: 'Time', render: (item) => new Date(String(item.createdAt)).toLocaleString() },
            { key: 'level', header: 'Level', render: (item) => String(item.level) },
            { key: 'score', header: 'Score', render: (item) => String(item.score) },
            { key: 'context', header: 'Context', render: (item) => String(item.context) },
            { key: 'signals', header: 'Contributions', render: (item) => <details><summary className="cursor-pointer">View</summary><pre className="mt-2 max-w-md whitespace-pre-wrap text-xs">{JSON.stringify(item.signals, null, 2)}</pre></details> },
          ]} items={(assessmentData?.items ?? []) as Array<Record<string, unknown>>} loading={assessmentsQuery.isLoading} error={assessmentsQuery.isError ? 'Failed to load assessments' : undefined} />
          {assessmentData && <div className="mt-4"><Pagination page={assessmentData.pagination.page} totalPages={assessmentData.pagination.totalPages} onPageChange={setPage} /></div>}
        </Card>
      )}
      {unblockId && (
        <Card padding="lg"><h2 className="font-semibold">Unblock {unblockName}</h2><p className="mt-1 text-sm text-slate-500">A note is required for the audit record.</p><label className="mt-4 block text-sm" htmlFor="unblock-note">Unblock note</label><textarea id="unblock-note" minLength={5} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} className="mt-1 min-h-24 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />{unblockMutation.isError && <Alert variant="error">Could not unblock voter</Alert>}<div className="mt-4 flex gap-3"><Button onClick={() => unblockMutation.mutate()} disabled={note.trim().length < 5} isLoading={unblockMutation.isPending}>Confirm unblock</Button><Button variant="secondary" onClick={() => { setUnblockId(null); setNote(''); }}>Cancel</Button></div></Card>
      )}
    </div>
  );
}
