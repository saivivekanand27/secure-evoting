import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput, Select, StatusBadge } from '@/components/ui/Phase2Controls';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/providers/ToastProvider';
import { phase2Api, type Voter } from '@/services/phase2';
import { faceApi } from '@/services/face';

export default function Voters() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<Voter | null>(null);
  const [faceReset, setFaceReset] = useState<Voter | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const query = useQuery({ queryKey: ['admin-voters', { page, search, status }], queryFn: () => phase2Api.voters.list({ page, pageSize: 20, search: search || undefined, status: status || undefined, sort: 'createdAt', order: 'desc' }) });
  const mutation = useMutation({ mutationFn: (voter: Voter) => phase2Api.voters.setStatus(voter.id, voter.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-voters'] }); setSelected(null); toast('Voter status updated', 'success'); } });
  const resetMutation = useMutation({ mutationFn: (voter: Voter) => faceApi.adminReset(voter.id), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-voters'] }); setFaceReset(null); toast('Face profile reset', 'success'); } });

  return (
    <div className="space-y-6"><div><h1 className="text-2xl font-bold text-slate-900">Voter Management</h1><p className="mt-1 text-sm text-slate-500">Suspend or reactivate registered voters.</p></div><Card padding="lg"><div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px]"><SearchInput aria-label="Search voters" placeholder="Search name, voter ID, or email" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /><Select aria-label="Filter voter status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option><option>ACTIVE</option><option>SUSPENDED</option></Select></div><DataTable<Voter> columns={[{ key: 'name', header: 'Voter', render: (item) => <div><p className="font-medium text-slate-900">{item.fullName}</p><p className="text-xs text-slate-500">{item.email}</p></div>},{ key: 'id', header: 'Voter ID', render: (item) => item.voterId},    { key: 'status', header: 'Status', render: (item) => <div className="space-y-1"><StatusBadge status={item.status} />{item.blockedUntil && <StatusBadge status={`Blocked until ${new Date(item.blockedUntil).toLocaleTimeString()}`} />}</div>},{ key: 'face', header: 'Face', render: (item) => <StatusBadge status={item.faceEnrolled ? 'Enrolled' : 'Not enrolled'} />},{ key: 'action', header: 'Action', render: (item) => <div className="flex flex-wrap gap-2"><Button variant={item.status === 'ACTIVE' ? 'danger' : 'secondary'} size="sm" onClick={() => setSelected(item)}>{item.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</Button>{item.faceEnrolled && <Button variant="secondary" size="sm" onClick={() => setFaceReset(item)}>Reset face</Button>}</div>}]} items={query.data?.items ?? []} loading={query.isLoading} error={query.isError ? 'Failed to load voters' : undefined} emptyMessage="No voters match this view." />{query.data && <div className="mt-4"><Pagination page={query.data.pagination.page} totalPages={query.data.pagination.totalPages} onPageChange={setPage} /></div>}</Card>{selected && <ConfirmDialog isOpen title={selected.status === 'ACTIVE' ? 'Suspend voter' : 'Reactivate voter'} description={selected.status === 'ACTIVE' ? `Suspend ${selected.fullName}? Existing sessions will lose access immediately.` : `Reactivate ${selected.fullName}?`} destructive={selected.status === 'ACTIVE'} confirmLabel={selected.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'} onClose={() => setSelected(null)} onConfirm={() => mutation.mutate(selected)} loading={mutation.isPending} />}{faceReset && <ConfirmDialog isOpen title="Reset face profile" description={`Reset the encrypted face profile for ${faceReset.fullName}?`} destructive confirmLabel="Reset" onClose={() => setFaceReset(null)} onConfirm={() => resetMutation.mutate(faceReset)} loading={resetMutation.isPending} />}</div>
  );
}
