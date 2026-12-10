import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput, Select } from '@/components/ui/Phase2Controls';
import { phase2Api } from '@/services/phase2';

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const query = useQuery({ queryKey: ['audit', { page, entityType, entityId }], queryFn: () => phase2Api.audit({ page, pageSize: 20, entityType: entityType || undefined, entityId: entityId || undefined }) });

  return (
    <div className="space-y-6"><div><h1 className="text-2xl font-bold text-slate-900">Audit Log</h1><p className="mt-1 text-sm text-slate-500">Immutable administrative activity records.</p></div><Card padding="lg"><div className="mb-4 grid gap-3 sm:grid-cols-[200px_1fr]"><Select aria-label="Entity type" value={entityType} onChange={(event) => { setEntityType(event.target.value); setPage(1); }}><option value="">All entity types</option><option>Election</option><option>Candidate</option><option>ElectionVoter</option><option>Voter</option></Select><SearchInput aria-label="Entity ID" placeholder="Filter by entity ID" value={entityId} onChange={(event) => { setEntityId(event.target.value); setPage(1); }} /></div><DataTable columns={[{ key: 'time', header: 'Time', render: (item: { createdAt: string }) => new Date(item.createdAt).toLocaleString() },{ key: 'action', header: 'Action', render: (item: { action: string }) => <span className="font-medium text-slate-900">{item.action}</span> },{ key: 'entity', header: 'Entity', render: (item: { entityType: string; entityId?: string }) => `${item.entityType}${item.entityId ? ` · ${item.entityId}` : ''}` },{ key: 'admin', header: 'Admin', render: (item: { admin: { fullName: string } }) => item.admin.fullName }]} items={query.data?.items ?? []} loading={query.isLoading} error={query.isError ? 'Failed to load audit logs' : undefined} emptyMessage="No audit entries found." />{query.data && <div className="mt-4"><Pagination page={query.data.pagination.page} totalPages={query.data.pagination.totalPages} onPageChange={setPage} /></div>}</Card></div>
  );
}
